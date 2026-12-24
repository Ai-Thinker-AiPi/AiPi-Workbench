# B-03 独立代码评审

- 评审人：`reviewer-b03`（独立 Reviewer，未参与实现；全程只读、未启动 Electron）
- 评审日期：2026-12-18
- 对象：`main`（`01e2a3e`）→ `fix/b-03-toolbar-overlap`（`094f31b`）的 diff
- **Verdict：PASS WITH NOTES**（当前 `standalone` 中文主线无阻塞缺陷）

> 范围裁定：`HANDOFF.md` 与 `AGENTS.md` 明确当前主线是 `standalone/`，旧 DSH 插件是 legacy；`standalone/renderer/index.html` 固定 `lang="zh-CN"`。因此 legacy DSH 的英文布局问题不计入 B-03 本次验收阻塞，登记为后续待办（BACKLOG B-24）。如果产品负责人将 legacy 英文纳入交付范围，N1 应升级为阻塞并改判 `CHANGES REQUESTED`。

## 阻塞

无（针对 standalone 中文主线的 1024/1180、恢复、缩放、拖宽、长标题、编辑态）。

## 非阻塞发现

| 编号 | 级别 | 发现 / 建议 | 处置 |
|---|---|---|---|
| N1 | 重要（范围外） | 英文 locale/legacy DSH 下新布局仍会重叠：`100cqw - 664px` 按中文右侧组 322px 预算写死；英文右侧组约 393px。legacy 也不加载 `theme.css`（saved-path/recent 样式只在独立版）。这是旧版已有问题，非 B-03 新回归 | 当前主线放行；登记 B-24，明确仅中文 standalone 覆盖 |
| N2 | 重要（测试） | 原“1180→1024 动态缩放”断言不辨别 resize listener（默认 chatW=248 时即使不夹紧也不重叠）；1024 重开/长名缺 outerWidth 前置；`toolbarLayoutOk` 未要求 right.w>0 | 后续 test/docs 提交已补强：先拖对话栏到最宽再缩 1024，并要求 chat 渲染宽 ≤221；1024 两项加 outerWidth 前置；右侧组补可见宽检查。重新运行 `test:s2` 86 PASS，原始输出归档 `evidence/b03-s2-smoke.out` |
| N3 | 测试/证据 | B-03 先前没有新的原始回执；`evidence/s2-smoke.out` 仍是 80 项 | 已归档 `evidence/b03-s2-smoke.out`（86 项）与独立验收原始证据 `evidence/b03-qa/`（原始 token 已脱敏） |
| N4 | 窄窗口残余（非本次引入） | `leftWidth` 只夹 180–420；1440 保存 leftWidth=420 的工程在 1024 恢复或由宽缩窄时会超出内容宽（约 152px），聊天被裁；B-03 工具栏本身不受影响 | 登记 B-23（新待办，后续处理） |
| N5 | 文档/数字 | README/HANDOFF 仍有旧构建“100 文件”数字；安装包还是旧 100 文件 dist 构建的，未带 B-03 | 当前文档已更新为 99 文件 / 386,043,202 字节（368.2 MiB）；发布前必须重打安装包，B-02 仍未闭环 |
| N6 | 兼容性 | `container-type:inline-size`/`cqw` 需 Chromium ≥105；当前 Electron 44.11.5 无问题，但缺 `@supports` 回退；664px 与中文字体/文案强耦合 | 与 N1 一起并入 B-24；当前 Electron 最低版本固定，不是当前阻塞 |

## 复核依据

- diff 共 14 个文件；HEAD=`094f31b`；`git status --porcelain` 空；`git diff --check` exit 0。
- `node --check lib/client.js`、`node --check standalone/s2-test.cjs`、`node scripts/check.mjs` 通过。
- 通读 `lib/client.js` 工具栏 CSS、`fitChat`、恢复夹紧、resize effect、JSX；通读 s2-test 新增块；核对文档/截图/证据。
- 产物独立计数 99 files / 386,043,202 B；exe / BUILD-INFO / client 哈希一致。
- 静态布局复刻（临时目录、headless Edge，未启动 Electron）中文五场景与实现读数吻合到 0.1px；另测英文/legacy/编辑态/长名/边界。
- 按分工未启动 Electron GUI；实际黑盒结果由独立 Tester `qa-b03` 提交（AC-B03-01 PASS）。

原始结论：**PASS WITH NOTES**，建议 B-03 合并/关闭；N1（若不在范围）与 N4 转后续，N2/N3/N5 已在后续补强中处理。
