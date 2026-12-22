const scenes = {
  morning: { sky: "#d9f1f1", pictures: ["coast", "peaks", "balloons"] },
  noon: { sky: "#cbecfb", pictures: ["sails", "windmill", "train"] },
  night: { sky: "#172846", pictures: ["harbor", "aurora", "observatory"] },
};
const slideMs = 8000;

// Use the device clock independently of the account's ledger time zone.
export function headerAt(now = new Date()) {
  const hour = now.getHours();
  const period = hour < 5 || hour >= 18 ? "night" : hour < 11 ? "morning" : "noon";
  const { sky, pictures } = scenes[period];
  const greeting = period === "night" ? "晚上好" : period === "morning" ? "早上好" : hour < 14 ? "中午好" : "下午好";
  const slide = Math.floor(now.getTime() / slideMs) % pictures.length;
  return { sky, pictures, greeting, slide, night: period === "night" };
}

export function watchHeader(update: (header: ReturnType<typeof headerAt>) => void) {
  let timer: number;
  let currentSky = "";
  function refresh() {
    const now = new Date();
    const header = headerAt(now);
    if (header.sky !== currentSky) {
      currentSky = header.sky;
      wx.setNavigationBarColor({
        backgroundColor: header.sky,
        frontColor: header.night ? "#ffffff" : "#000000",
      });
    }
    update(header);
    // Both tabs resume at the same frame, even after the app sleeps.
    timer = setTimeout(refresh, slideMs - now.getTime() % slideMs);
  }
  refresh();
  return () => clearTimeout(timer);
}

export function headerNav() {
  const rect = wx.getMenuButtonBoundingClientRect();
  return rect && rect.height > 0 && rect.top > 0
    ? { top: rect.top, height: rect.height } : { top: 44, height: 32 };
}
