export function headerData(email: string) {
  const rect = wx.getMenuButtonBoundingClientRect();
  const nav = rect && rect.height > 0 && rect.top > 0
    ? { top: rect.top, height: rect.height } : { top: 44, height: 32 };
  // Match the account name and avatar derived by the mobile session endpoint.
  const name = Array.from(email.split("@")[0].trim()).slice(0, 24).join("") || "user";
  return { nav, name, avatar: Array.from(name)[0].toUpperCase() };
}
