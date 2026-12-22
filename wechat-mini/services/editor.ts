export type Tap = WechatMiniprogram.CustomEvent;
export type Input = WechatMiniprogram.CustomEvent<{ value: string }>;

// Send only edited fields, with their original values for the server's conflict check.
export function edits(original: Record<string, unknown>, values: Record<string, unknown>) {
  const base: Record<string, unknown> = {};
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (original[key] !== value) {
      base[key] = original[key] ?? null;
      changes[key] = value;
    }
  }
  return { base, changes };
}

export function confirmDelete(title: string, label: string): Promise<boolean> {
  return new Promise(resolve => wx.showModal({
    title, content: "确定删除「" + label + "」吗？删除后将同步到电脑。",
    confirmText: "删除", success: res => resolve(res.confirm),
  }));
}
