Component({
  properties: {
    state: {
      type: String,
      value: "synced",
    },
    pendingCount: {
      type: Number,
      value: 0,
    },
    conflictCount: {
      type: Number,
      value: 0,
    },
  },
  data: {
    label: "已同步",
  },
  observers: {
    "state, pendingCount, conflictCount": function (
      state: string,
      pendingCount: number,
      conflictCount: number,
    ) {
      let label = "已同步";
      if (state === "conflict" || conflictCount > 0) {
        label = `冲突 (${conflictCount})`;
      } else if (state === "offline") {
        label = pendingCount > 0 ? `离线 · 待发 ${pendingCount}` : "离线";
      } else if (state === "syncing") {
        label = "同步中";
      } else if (state === "pending" || pendingCount > 0) {
        label = `待同步 ${pendingCount}`;
      }
      this.setData({ label });
    },
  },
  methods: {
    onTap() {
      this.triggerEvent("tapbadge");
    },
  },
});
