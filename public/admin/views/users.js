import {
  el, icon, state, api, pageHead, card, field, textInput, openDrawer,
  confirmDialog, toast, fmtDate, timeAgo,
} from '../lib.js';

function roleName(role) {
  return state.meta?.roles?.[role]?.label || role;
}

function initials(name) {
  return [...String(name || '?')].slice(0, 2).join('');
}

function permGroups(permissions) {
  const groups = new Map();
  for (const permission of permissions) {
    if (!groups.has(permission.group)) groups.set(permission.group, []);
    groups.get(permission.group).push(permission);
  }
  return groups;
}

export default async function render() {
  let users = [];
  async function load() {
    const data = await api('/api/admin/users');
    users = data.users || [];
  }
  await load();

  const refresh = async () => {
    await load();
    const page = document.getElementById('page');
    if (page) page.replaceChildren(await render());
  };

  const resetPassword = (user) => {
    const input = textInput({ type: 'password', placeholder: '至少 8 位', autocomplete: 'new-password' });
    const error = el('p', { class: 'notice notice--danger', hidden: true });
    let drawer;
    const save = el('button', { class: 'btn btn-primary', type: 'button' }, '重置密码');
    save.addEventListener('click', async () => {
      error.hidden = true;
      if (input.value.length < 8) {
        error.textContent = '密码至少需要 8 个字符';
        error.hidden = false;
        return;
      }
      save.disabled = true;
      try {
        await api(`/api/admin/users/${user.id}/password`, { method: 'POST', json: { password: input.value } });
        toast(`已重置 ${user.displayName} 的密码`);
        drawer.close();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        save.disabled = false;
      }
    });
    drawer = openDrawer({
      title: `重置 ${user.displayName} 的密码`,
      description: '重置后该账号的所有登录会话会立即失效。',
      width: 420,
      content: el('div', { class: 'form-stack' }, field('新密码', input, '至少 8 个字符，请通过安全渠道告知本人'), error),
      footer: [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => drawer.close() }, '取消'), save],
    });
  };

  const setDisabled = async (user) => {
    const disabling = !user.disabled;
    const ok = await confirmDialog({
      title: disabling ? `停用 ${user.displayName}？` : `恢复 ${user.displayName}？`,
      message: disabling ? '该账号会立即退出登录，且无法再次登录。' : '恢复后该账号可以重新登录。',
      confirmLabel: disabling ? '停用账号' : '恢复账号',
      danger: disabling,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/users/${user.id}`, { method: 'PATCH', json: { disabled: disabling } });
      toast(disabling ? '账号已停用' : '账号已恢复');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async (user) => {
    const ok = await confirmDialog({
      title: `删除 ${user.displayName}？`,
      message: `账号 ${user.username} 会被永久删除，已登录的会话立即失效。内容与审计记录会保留。`,
      confirmLabel: '删除账号',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/admin/users/${user.id}`, { method: 'DELETE' });
      toast('账号已删除');
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openEditor = (existing = null) => {
    const isEdit = Boolean(existing);
    const allPerms = state.meta?.permissions || [];
    const roles = state.meta?.roles || {};
    let role = existing?.role || 'viewer';
    const baseFor = (key) => {
      if (key === 'admin') return allPerms.map((item) => item.key);
      return roles[key]?.perms || [];
    };
    let effective = new Set(existing
      ? (existing.role === 'admin' ? allPerms.map((p) => p.key) : [...baseFor(existing.role), ...(existing.grants || [])].filter((p) => !(existing.revokes || []).includes(p)))
      : baseFor(role));

    const usernameInput = textInput({ value: existing?.username || '', placeholder: '2–24 位中文、字母、数字', autocomplete: 'off' });
    if (isEdit) usernameInput.disabled = true;
    const displayInput = textInput({ value: existing?.displayName || '', placeholder: '显示名称', maxlength: 40 });
    const titleInput = textInput({ value: existing?.title || '', placeholder: '例如：责任编辑', maxlength: 40 });
    const passwordInput = textInput({ type: 'password', placeholder: '至少 8 位', autocomplete: 'new-password' });
    let disabled = Boolean(existing?.disabled);
    const disabledSwitch = (() => {
      const button = el('button', {
        class: `switch${disabled ? ' is-on' : ''}`,
        type: 'button',
        role: 'switch',
        'aria-checked': String(disabled),
        onclick: () => {
          disabled = !disabled;
          button.classList.toggle('is-on', disabled);
          button.setAttribute('aria-checked', String(disabled));
        },
      }, el('span', { class: 'switch-dot' }));
      return button;
    })();

    const roleCards = el('div', { class: 'role-select-cards' });
    const permWrap = el('div', { class: 'perm-groups' });
    const error = el('p', { class: 'notice notice--danger', hidden: true });
    const summary = el('p', { class: 'field-hint', style: { 'margin-top': '6px' } });

    const renderRoles = () => {
      roleCards.replaceChildren();
      for (const key of state.meta?.roleKeys || ['admin', 'editor', 'viewer']) {
        const info = roles[key];
        if (!info) continue;
        const cardEl = el('button', {
          class: `role-card${role === key ? ' is-active' : ''}`,
          type: 'button',
          onclick: () => {
            role = key;
            effective = new Set(baseFor(key));
            renderRoles();
            renderPermissions();
          },
        },
        el('strong', {}, info.label),
        el('span', {}, info.description));
        roleCards.append(cardEl);
      }
    };

    const renderPermissions = () => {
      permWrap.replaceChildren();
      const isAdmin = role === 'admin';
      for (const [group, list] of permGroups(allPerms)) {
        const box = el('div', { class: 'perm-group' },
          el('div', { class: 'perm-group-head' }, group));
        for (const permission of list) {
          const input = el('input', {
            type: 'checkbox',
            checked: isAdmin || effective.has(permission.key),
            disabled: isAdmin,
          });
          input.addEventListener('change', () => {
            if (input.checked) effective.add(permission.key);
            else effective.delete(permission.key);
          });
          box.append(el('label', { class: 'perm-item' },
            input,
            el('span', { class: 'perm-item-text' },
              el('strong', {}, permission.label),
              el('span', {}, permission.hint))));
        }
        permWrap.append(box);
      }
      const count = isAdmin ? allPerms.length : effective.size;
      summary.textContent = isAdmin
        ? '管理员默认拥有全部权限，不可单独取消。'
        : `当前角色实际拥有 ${count} 项权限。勾选的结果会作为该账号的最终权限。`;
    };
    renderRoles();
    renderPermissions();

    let drawer;
    const save = el('button', { class: 'btn btn-primary', type: 'button' }, isEdit ? '保存修改' : '创建账号');
    save.addEventListener('click', async () => {
      error.hidden = true;
      if (!displayInput.value.trim()) {
        error.textContent = '请填写显示名称';
        error.hidden = false;
        return;
      }
      if (!isEdit) {
        if (!usernameInput.value.trim()) {
          error.textContent = '请填写账号';
          error.hidden = false;
          return;
        }
        if (passwordInput.value.length < 8) {
          error.textContent = '初始密码至少需要 8 个字符';
          error.hidden = false;
          return;
        }
      }
      const base = baseFor(role);
      const grants = [...effective].filter((key) => !base.includes(key));
      const revokes = base.filter((key) => !effective.has(key));
      save.disabled = true;
      try {
        if (isEdit) {
          await api(`/api/admin/users/${existing.id}`, {
            method: 'PATCH',
            json: {
              displayName: displayInput.value.trim(),
              title: titleInput.value.trim(),
              role,
              grants,
              revokes,
              disabled,
            },
          });
          toast('账号已更新');
        } else {
          await api('/api/admin/users', {
            method: 'POST',
            json: {
              username: usernameInput.value.trim(),
              password: passwordInput.value,
              displayName: displayInput.value.trim(),
              title: titleInput.value.trim(),
              role,
              grants,
              revokes,
            },
          });
          toast('账号已创建');
        }
        drawer.close();
        await refresh();
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        save.disabled = false;
      }
    });

    const content = el('div', { class: 'form-stack' },
      el('div', { class: 'form-grid' },
        field('账号', usernameInput, isEdit ? '账号创建后不可修改' : '用于登录，支持中文'),
        field('显示名称', displayInput, '显示在审计日志与页面上'),
        field('职位 / 称呼', titleInput, '可选，例如「责任编辑」'),
        isEdit ? null : field('初始密码', passwordInput, '至少 8 位，创建后请及时告知本人')),
      el('div', { class: 'form-section' },
        el('p', { class: 'form-section-title' }, '角色'),
        el('p', { class: 'form-section-desc' }, '角色决定权限的起点；下方的勾选会覆盖角色默认值。'),
        roleCards),
      el('div', { class: 'form-section' },
        el('p', { class: 'form-section-title' }, '权限细项'),
        el('p', { class: 'form-section-desc' }, '管理员始终拥有全部权限；其他角色可逐项调整。'),
        permWrap,
        summary),
      isEdit && existing.id !== state.me.id
        ? el('div', { class: 'form-section' },
            el('div', { class: 'switch-row' },
              el('div', {}, el('span', {}, '停用账号'), el('small', { class: 'field-hint' }, '停用后无法登录，已有会话立即失效')),
              disabledSwitch))
        : null,
      error);

    drawer = openDrawer({
      title: isEdit ? `编辑 ${existing.displayName}` : '新建账号',
      description: isEdit ? existing.username : '创建一个新的后台账号并分配角色',
      width: 620,
      content,
      footer: [el('button', { class: 'btn btn-ghost', type: 'button', onclick: () => drawer.close() }, '取消'), save],
    });
  };

  const tableBody = el('tbody');
  if (!users.length) {
    tableBody.append(el('tr', {}, el('td', { colspan: '6' },
      el('p', { class: 'muted', style: { padding: '20px' } }, '还没有用户。'))));
  } else {
    for (const user of users) {
      const isSelf = user.id === state.me.id;
      tableBody.append(el('tr', {},
        el('td', {},
          el('div', { class: 'user-cell' },
            el('span', { class: `avatar avatar--${user.tone || 'ink'}`, style: { width: '34px', height: '34px' } }, initials(user.displayName)),
            el('div', {},
              el('strong', {}, user.displayName, isSelf ? el('span', { class: 'badge badge--accent', style: { 'margin-left': '6px' } }, '你') : null),
              el('small', {}, `@${user.username}${user.title ? ` · ${user.title}` : ''}`)))),
        el('td', {}, el('span', { class: `badge ${user.role === 'admin' ? 'badge--accent' : user.role === 'editor' ? 'badge--info' : 'badge--muted'}` }, roleName(user.role))),
        el('td', { class: 'num' }, `${user.permissions.length} 项`),
        el('td', {}, user.disabled ? el('span', { class: 'badge badge--danger' }, '已停用') : el('span', { class: 'badge badge--ok' }, '正常')),
        el('td', { class: 'num', title: user.lastLoginAt ? fmtDate(user.lastLoginAt, true) : '' }, user.lastLoginAt ? timeAgo(user.lastLoginAt) : '从未登录'),
        el('td', {},
          el('div', { class: 'row-actions' },
            el('button', { class: 'btn-icon', type: 'button', title: '编辑与权限', onclick: () => openEditor(user) }, icon('edit', 16)),
            el('button', { class: 'btn-icon', type: 'button', title: '重置密码', onclick: () => resetPassword(user) }, icon('key', 16)),
            isSelf ? null : el('button', {
              class: 'btn-icon',
              type: 'button',
              title: user.disabled ? '恢复账号' : '停用账号',
              onclick: () => setDisabled(user),
            }, icon(user.disabled ? 'check' : 'lock', 16)),
            isSelf ? null : el('button', { class: 'btn-icon is-danger', type: 'button', title: '删除账号', onclick: () => remove(user) }, icon('trash', 16))))));
    }
  }

  const head = pageHead({
    kicker: 'PEOPLE · 用户与权限',
    title: '用户与权限',
    description: '账号、角色与细项权限都在这里管理。管理员拥有全部权限，编辑与成员可按需逐项调整。',
    actions: [el('button', { class: 'btn btn-primary', type: 'button', onclick: () => openEditor() }, icon('plus'), '新建账号')],
  });

  const panel = card({
    title: '全部账号',
    subtitle: `${users.length} 个账号 · ${users.filter((user) => !user.disabled).length} 个可用`,
    body: el('div', { class: 'table-wrap' },
      el('table', { class: 'data-table' },
        el('thead', {}, el('tr', {},
          el('th', {}, '用户'),
          el('th', {}, '角色'),
          el('th', {}, '权限'),
          el('th', {}, '状态'),
          el('th', {}, '最近登录'),
          el('th', { style: { 'text-align': 'right' } }, '操作'))),
        tableBody)),
  });

  return el('div', { class: 'page' }, head, panel);
}
