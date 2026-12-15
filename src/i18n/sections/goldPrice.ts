export type GoldPriceText = {
  unit: string;
  low: string;
  high: string;
  previous: string;
  source: string;
  refresh: string;
  loading: string;
  unavailable: string;
  delayed: string;
  offline: string;
};

export const zhCN: GoldPriceText = {
  unit: "元/克", low: "最低", high: "最高", previous: "昨收", source: "新浪财经",
  refresh: "刷新金价", loading: "正在获取金价", unavailable: "暂时无法获取金价",
  delayed: "最近报价", offline: "更新失败，显示上次报价",
};

export const en: GoldPriceText = {
  unit: "CNY/g", low: "Low", high: "High", previous: "Prev.", source: "Sina Finance",
  refresh: "Refresh gold price", loading: "Loading quote", unavailable: "Quote unavailable",
  delayed: "Last quote", offline: "Update failed · Last quote",
};

export const es: GoldPriceText = {
  unit: "CNY/g", low: "Mín.", high: "Máx.", previous: "Cierre ant.", source: "Sina Finance",
  refresh: "Actualizar precio", loading: "Cargando precio", unavailable: "Precio no disponible",
  delayed: "Último precio", offline: "Sin conexión · Último precio",
};

export const ja: GoldPriceText = {
  unit: "人民元/g", low: "安値", high: "高値", previous: "前日終値", source: "新浪財経",
  refresh: "金価格を更新", loading: "金価格を取得中", unavailable: "金価格を取得できません",
  delayed: "最終価格", offline: "更新失敗 · 前回の価格",
};

export const ko: GoldPriceText = {
  unit: "위안/g", low: "저가", high: "고가", previous: "전일 종가", source: "시나 금융",
  refresh: "금 시세 새로고침", loading: "금 시세 확인 중", unavailable: "시세를 가져올 수 없습니다",
  delayed: "최근 시세", offline: "업데이트 실패 · 이전 시세",
};
