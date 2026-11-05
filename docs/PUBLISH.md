# 发布到 DSH 插件市场（用现成市场，不建自己的）

DSH 的插件市场不是独立站点，它由 `dsh-plugin-manager` 提供：**安装动作走 pnpm，包来源是 npm registry**（默认 `registry.npmjs.org`，可配私有源或 `registry.npmmirror.com` 作为回退）。所以「发布到市场」= **把包装发布到 npm**，用户在 DSH 的插件管理面板里按名字搜到并安装。

支持四种安装来源（见 `dsh-plugin-manager/lib/types/install-spec`）：

| 形式 | 例子 |
|---|---|
| registry 包名 | `aipi-workbench` / `aipi-workbench@0.4.0` |
| tarball URL | `https://…/aipi-workbench-0.4.0.tgz` |
| git 仓库 | `github:Ai-Thinker-AiPi/aipi-workbench` |
| 本地绝对路径 | `D:\…\AiPi-Workbench`（开发调试用） |

---

## 一、发布前检查（仓库侧，已具备）

- `package.json`
  - `name` / `version` / `description`
  - `dsh.bundle.patch` → `./cordis.patch.yml`
  - `dsh.client` → `{ platform: 'web', immediately: true }`
  - `engines.dsh` → 与当前宿主版本匹配（本机 `0.1.7-rc.2`）
  - `files` → `index.js` / `lib` / `cordis.patch.yml` / `README.md` / `LICENSE`
  - `homepage` / `repository` / `bugs` / `publishConfig.access=public`
- `cordis.patch.yml` 里插件行用 `aipi-workbench` 与包名一致
- `lib/client.js` 是**手写浏览器 bundle**，无构建步骤，安装后即被 loader 直接读取

打包体积实测：6 个文件，53.5 KB。

复核命令：

```powershell
npm pack --dry-run --json     # 看会发出去哪些文件
node scripts/check.mjs        # 装配自检（bundle id / 座位 / 宿主工具与路由）
```

## 二、发布（需要 npm 账号）

```powershell
npm login                     # 或 npm config set //registry.npmjs.org/:_authToken=...
npm publish                   # 首次发公开包，publishConfig 已声明 public
```

> 目前 `aipi-workbench` 在 npm 上**未被占用**（`npm view` 返回 404），可以直接用这个名字；若要用组织作用域，改成 `@ai-thinker/aipi-workbench` 并 `npm publish --access public`。

发版规范（建议）：

| 改动类型 | 版本 |
|---|---|
| 只改文案/样式/截图 | patch（0.4.x） |
| 新增面板功能、工具 | minor（0.5.0） |
| 破坏 `.aipi` 格式或工具参数 | major（1.0.0） |

发完可以顺手打 tag：

```powershell
git tag v0.4.0; git push origin v0.4.0
```

## 三、安装验证（等价于用户从市场装）

用一个**独立 profile** 验证，避免污染 desktop / web：

```powershell
# 1) 新建一个测试 profile（从 web 模板）
dsh rescue --from-default-profile web --profile pkgsmoke

# 2) 从 registry 安装（与市场按钮等价）
dsh plugin --profile pkgsmoke add aipi-workbench

# 3) 启动，确认左侧导轨出现「小安派工作台」、面板能打开、工具已注册
```

本地未发布时，可先用 tarball 或路径验证同一条安装链路：

```powershell
npm pack
dsh plugin --profile pkgsmoke add D:\path\to\aipi-workbench-0.4.0.tgz
```

验收点：

- 面板渲染、插件库 / 画布 / 逻辑区正常
- `workbench_state` 等 13 个工具出现在工具清单
- 重启后仍生效（宿主半边已加载）

## 四、市场展示信息（npm 侧决定观感）

市场的卡片信息基本来自 npm 元数据与 README：

| 字段 | 现状 |
|---|---|
| `description` | 中文一句话，已在 package.json |
| `keywords` | 已含 `dsh` / `dsh-plugin` / `deepseek-harness` 等，便于搜索 |
| README | 建议首屏放一张整机截图（绝对 URL，npm 才能显示） |
| 版本说明 | `npm publish` 自带 changelog 无，可在 GitHub Release 写 |

README 首图建议指向仓库内已提交的截图：

```
![小安派工作台](https://raw.githubusercontent.com/Ai-Thinker-AiPi/aipi-workbench/main/docs/report/img/01-overview.png)
```

## 五、已知风险

1. **`serialport` 是 optionalDependency**：pnpm 安装时若预编译二进制与本机 Node ABI 不匹配会失败；插件本身做了懒加载兜底（串口工具报错、其余功能不受影响），但市场安装日志里可能出现警告，需要提前说明。
2. **宿主半边改动必须重启**：包更新后用户需重启 DSH 才会加载新宿主代码；客户端半边相对轻。
3. **包里只有 `lib/client.js`**：如果以后拆多文件或加资源，记得同步 `files` 字段，否则安装后缺文件。

---

## 待办（需要你提供）

- [ ] npm 账号与发布权限（`npm login` 或提供 token）
- [ ] 确认包名：`aipi-workbench` 还是 `@ai-thinker/aipi-workbench`
- [ ] 确认首发版本号（建议 `0.4.0` 直接发）
- [ ] 是否同步发布到 npmmirror（npm 发完通常会被镜像自动同步）
