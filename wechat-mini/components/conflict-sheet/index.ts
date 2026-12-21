import type { ConflictItem } from "../../services/types";

Component({
  properties: {
    visible: {
      type: Boolean,
      value: false,
    },
    conflicts: {
      type: Array,
      value: [] as ConflictItem[],
    },
  },
  methods: {
    noop() {
      // Prevent sheet backdrop tap propagation.
    },
    onClose() {
      this.triggerEvent("close");
    },
    onResolve(event: WechatMiniprogram.CustomEvent) {
      const idx = Number(event.currentTarget.dataset.index);
      const choice = event.currentTarget.dataset.choice as "client" | "server";
      const list = (this.data.conflicts || []) as ConflictItem[];
      const item = list[idx];
      if (!item) return;
      this.triggerEvent("resolve", { item, choice });
    },
  },
});
