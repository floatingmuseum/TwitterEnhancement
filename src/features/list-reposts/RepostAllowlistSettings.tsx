import { useEffect, useState, type FormEvent } from 'react';
import { normalizeHandle } from '../user-notes/note-model';
import { watchRepostPreferences, type ListRepostPreferenceRepository } from './list-repost-preference';

export function RepostAllowlistSettings({ repository }: { repository: ListRepostPreferenceRepository }) {
  const [handles, setHandles] = useState<ReadonlySet<string> | null>(null);
  const [input, setInput] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => watchRepostPreferences(repository, (preferences, loaded) => {
    if (loaded) setHandles(preferences.allowedReposters);
  }, () => setMessage('名单读取失败，请刷新页面重试。')), [repository]);

  async function save(handle: string, allowed: boolean) {
    setSaving(true);
    setMessage('');
    try {
      await repository.setReposterAllowed(handle, allowed);
      if (allowed) setInput('');
      setMessage(allowed ? `已添加 @${handle}` : `已移除 @${handle}`);
    } catch {
      setMessage('名单保存失败，请重试。');
    } finally {
      setSaving(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !handles) return;
    let handle: string;
    try {
      handle = normalizeHandle(input);
    } catch {
      setMessage('请输入有效的 X 用户名，可包含 1 至 15 个字母、数字或下划线。');
      return;
    }
    if (handles.has(handle)) {
      setMessage(`@${handle} 已在名单中。`);
      return;
    }
    void save(handle, true);
  }

  return (
    <section className="repost-settings" aria-labelledby="repost-allowlist-heading">
      <div className="repost-settings__intro">
        <h2 id="repost-allowlist-heading">转贴白名单</h2>
        <p>即使关闭「显示转贴」，也始终显示这些用户的无附言转贴。</p>
      </div>
      <div className="repost-allowlist">
        <form aria-label="添加转贴用户" onSubmit={add}>
          <label htmlFor="repost-allowlist-handle">X 用户名</label>
          <div className="repost-allowlist__input">
            <input
              id="repost-allowlist-handle"
              value={input}
              placeholder="@用户名"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={!handles}
              readOnly={saving}
              onChange={event => {
                setInput(event.target.value);
                setMessage('');
              }}
            />
            <button type="submit" className="button button--primary" disabled={!handles || saving || !input.trim()}>
              添加
            </button>
          </div>
        </form>
        <p className="repost-allowlist__status" role="status">{message}</p>
        {handles && handles.size > 0 && (
          <ul aria-label="白名单用户">
            {[...handles].sort().map(handle => (
              <li key={handle}>
                <span>@{handle}</span>
                <button
                  type="button"
                  className="text-button"
                  disabled={saving}
                  aria-label={`移除 @${handle}`}
                  onClick={() => void save(handle, false)}
                >移除</button>
              </li>
            ))}
          </ul>
        )}
        {handles?.size === 0 && <p className="repost-allowlist__empty">尚未添加用户</p>}
      </div>
    </section>
  );
}
