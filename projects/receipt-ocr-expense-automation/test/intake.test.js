const test = require('node:test'),
  a = require('node:assert/strict'),
  { loadLib } = require('../scripts/bundle');
const l = loadLib('settings.js', 'intake.js');
const s = l.readIntakeSettings({
  spreadsheetId: 's',
  allowedSenders: 'ex.ph,a@b.com',
});
test('sizes', () =>
  a.deepEqual(
    [
      '245 kB',
      '1.2 MB',
      '900 B',
      '12.5 KB',
      '3 MiB',
      '1,234 kB',
      '512 bytes',
      '1 KiB',
      '1 GB',
      '1 GiB',
      1.8,
      'x',
    ].map(l.parseFileSize),
    [
      245000,
      1200000,
      900,
      12500,
      3145728,
      1234000,
      512,
      1024,
      1e9,
      1073741824,
      2,
      null,
    ],
  ));
for (const [kind, files] of Object.entries({
  image: [
    'a.jpg',
    'a.jpe',
    'a.jpeg',
    'a.bmp',
    'a.tiff',
    'a.tif',
    'a.gif',
    'a.webp',
    'a.png',
  ],
  ignore: ['winmail.dat', 'a.ics', 'a.vcf', 'a.p7s', 'a.p7m', 'a.asc', 'a.sig'],
  unsupported: ['a.heic', 'a.heif', 'a.eml', 'a.docx'],
  pdf: ['a.PDF'],
}))
  for (const fileName of files)
    test(fileName, () =>
      a.equal(
        l.classifyAttachment(
          { fileName, mimeType: 'application/octet-stream' },
          s,
        ).kind,
        kind,
      ),
    );
test('MIME and limits', () => {
  a.equal(
    l.classifyAttachment(
      { fileName: 'a.pdf', mimeType: 'image/jpeg; name=x.jpg' },
      s,
    ).kind,
    'image',
  );
  a.equal(
    l.classifyAttachment({ fileName: 'a.pdf', fileSize: '8.1 MB' }, s).reason,
    'file too large (8.1 MB; limit 7.0 MB)',
  );
  a.match(
    l.classifyAttachment({ fileName: 'f.eml' }, s).reason,
    /forward the email inline/,
  );
});
test('senders', () => {
  for (const from of [
    'Name <A@B.com>',
    '"Name" <a@b.com>',
    { value: [{ address: 'A@b.com', name: 'Name' }] },
  ])
    a.deepEqual(l.parseSender(from), { address: 'a@b.com', name: 'Name' });
  a.equal(l.parseSender().address, '');
  a.deepEqual(
    ['a@ex.ph', 'a@ops.ex.ph', 'a@notex.ph', 'A@B.com', 'b@b.com'].map((x) =>
      l.isAllowedSender(x, s.allowedSenders),
    ),
    [true, true, false, true, false],
  );
});
test('body, tags, split', () => {
  const subject = 'FW: RE: Client lunch #reimburse #PRJ-1042',
    email = { subject, from: 'a@ex.ph', id: 'id' };
  a.deepEqual(l.parseSubmissionTags(subject, ''), {
    reimbursable: true,
    projectCode: 'PRJ-1042',
    note: 'Client lunch',
  });
  a.equal(l.parseSubmissionTags(subject, '#company').reimbursable, null);
  a.equal(
    l.htmlToText(
      '<head>bad</head><style>bad</style><script>x</script><p>&amp; &lt; &#x41;</p>&nbsp;&#39;',
    ),
    "& < A\n'",
  );
  a.equal(l.looksLikeEmailReceipt('invoice', 'see attached'), false);
  const logo = {
    key: 'attachment_0',
    fileName: 'image001.png',
    fileSize: '6 kB',
  };
  a.equal(
    l.splitEmail(
      { ...email, html: '<div>Receipt &#8369;50</div>' },
      [logo],
      s,
    )[0].kind,
    'email_body',
  );
  a.equal(l.splitEmail(email, [logo], s)[0].flagCode, 'no_receipt_found');
  a.match(
    l.splitEmail(
      email,
      [{ ...logo, fileName: 'i.heic', fileSize: '1 MB' }],
      s,
    )[0].reason,
    /HEIC.*JPG/,
  );
  const files = [1, 2].map((i) => ({
    key: 'attachment_' + i,
    fileName: 'image.jpg',
  }));
  const rows = l.splitEmail(email, files, s);
  a.notEqual(rows[0].rowId, rows[1].rowId);
  a.equal(rows[1].attachmentKey, '2');
  a.deepEqual(l.splitEmail({ ...email, from: 'x@y' }, files, s), []);
});
for (const prefix of ['<', '<a'])
  test('linear HTML scan for repeated ' + prefix, () => {
    const input = prefix.repeat(200000 / prefix.length);
    const start = performance.now();
    const result = l.htmlToText(input);
    const elapsed = performance.now() - start;
    a.ok(elapsed < 300, elapsed + ' ms');
    a.equal(result, input);
  });
