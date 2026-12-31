import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, effectivePermissions, hasPermission,
  loginLockSeconds, noteLoginFailure, clearLoginFailures,
} from '../src/auth.js';

test('密码哈希：scrypt 加盐且可验证', async () => {
  const hash = await hashPassword('Inkpress@2026');
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword('Inkpress@2026', hash), true);
  assert.equal(await verifyPassword('wrong-password', hash), false);
  assert.equal(await verifyPassword('Inkpress@2026', 'broken'), false);
});

test('密码哈希：相同密码产生不同盐', async () => {
  const a = await hashPassword('same-password');
  const b = await hashPassword('same-password');
  assert.notEqual(a, b);
});

test('权限：管理员拥有全部权限', () => {
  const user = { role: 'admin' };
  assert.equal(effectivePermissions(user).length, 10);
  assert.equal(hasPermission(user, 'user.manage'), true);
});

test('权限：编辑角色与细项覆盖', () => {
  const editor = { role: 'editor', grants: [], revokes: [] };
  const perms = effectivePermissions(editor);
  assert.ok(perms.includes('asset.upload'));
  assert.ok(!perms.includes('user.manage'));
  assert.ok(perms.includes('layout.manage'));

  const restricted = { role: 'editor', grants: ['audit.read'], revokes: ['asset.delete'] };
  assert.ok(effectivePermissions(restricted).includes('audit.read'));
  assert.ok(!effectivePermissions(restricted).includes('asset.delete'));
});

test('权限：成员默认无管理权限', () => {
  assert.deepEqual(effectivePermissions({ role: 'viewer' }), []);
  assert.equal(hasPermission({ role: 'viewer' }, 'asset.upload'), false);
});

test('登录限流：连续失败后锁定', () => {
  const ip = `test-${Date.now()}`;
  clearLoginFailures(ip, 'someone');
  assert.equal(loginLockSeconds(ip, 'someone'), 0);
  for (let i = 0; i < 5; i += 1) noteLoginFailure(ip, 'someone');
  assert.ok(loginLockSeconds(ip, 'someone') > 0);
  clearLoginFailures(ip, 'someone');
  assert.equal(loginLockSeconds(ip, 'someone'), 0);
});
