import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectUpload, imageSize, parseMultipart, uploadPath } from '../src/upload.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const seed = path.join(here, '..', 'seed');

test('multipart：解析字段与文件', () => {
  const boundary = '----inkpress-test';
  const body = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="tags"\r\n\r\ndemo,test\r\n`
    + `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="a.txt"\r\nContent-Type: text/plain\r\n\r\nhello world\r\n`
    + `--${boundary}--\r\n`,
  );
  const { fields, files } = parseMultipart(body, boundary);
  assert.equal(fields.tags, 'demo,test');
  assert.equal(files.length, 1);
  assert.equal(files[0].filename, 'a.txt');
  assert.equal(files[0].data.toString('utf8'), 'hello world');
});

test('图片识别：读取真实宽高', () => {
  const buffer = fs.readFileSync(path.join(seed, 'sunset-terrace.jpg'));
  const detected = detectUpload(buffer, 'sunset-terrace.jpg');
  assert.equal(detected.kind, 'image');
  assert.equal(detected.ext, 'jpg');
  assert.equal(detected.width, 1600);
  assert.equal(detected.height, 1100);
  assert.equal(imageSize(buffer, 'jpg').width, 1600);
});

test('图片识别：内容与扩展名不一致时拒绝', () => {
  const buffer = fs.readFileSync(path.join(seed, 'sunset-terrace.jpg'));
  assert.throws(() => detectUpload(buffer, 'fake.png'), /不一致/);
});

test('上传拒绝 SVG 与可执行文件', () => {
  assert.throws(() => detectUpload(Buffer.from('<svg onload=alert(1)></svg>'), 'x.svg'), /不支持/);
  assert.throws(() => detectUpload(Buffer.from('MZ....'), 'x.exe'), /不支持/);
});

test('文本文件必须为 UTF-8', () => {
  const buffer = Buffer.from([0xff, 0xfe, 0x00, 0x00]);
  assert.throws(() => detectUpload(buffer, 'x.md'), /UTF-8|二进制/);
});

test('存储文件名只允许哈希命名', () => {
  assert.match(uploadPath(`${'a'.repeat(64)}.jpg`), /uploads/);
  assert.throws(() => uploadPath('../../etc/passwd'), /不合法/);
});
