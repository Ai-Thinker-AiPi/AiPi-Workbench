# 写一个硬件插件（共创指南）

工作台的硬件插件是**纯数据**：一份 `aipi-plugin.json` 清单，描述「这个硬件是什么、能上报什么事件、能接收什么参数」。不需要写代码，也不需要重新打包工作台——写完清单，别人就能装。

## 1. 最小清单

```json
{
  "schema": 1,
  "id": "my-soil",
  "name": "土壤湿度探头",
  "nameEn": "Soil moisture probe",
  "version": "0.1.0",
  "category": "传感器",
  "icon": "temp",
  "description": "测量土壤含水率，低于阈值时上报 soil_dry。",
  "capability": {
    "cap": "sensor.read_soil",
    "type": "sensor",
    "events": ["soil_dry"],
    "params": []
  }
}
```

## 2. 字段说明

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | ✅ | 唯一标识，只能用小写字母、数字、点、下划线、短横线（如 `my-soil`） |
| `name` / `nameEn` | ✅ | 显示名称；`nameEn` 缺省时用 `name` |
| `version` | ✅ | 语义化版本；宿主更新查询比较它 |
| `category` | ✅ | `主机` / `传感器` / `控制类` / `电机类` / `AI语音` |
| `icon` | ✅ | 内置图标键：`hub` `radar` `temp` `light` `relay` `screen` `servo` `motor` `voice` `chip` |
| `iconSvg` | 可选 | 直接给一段 SVG，优先于 `icon` |
| `capability.cap` | ✅ | 能力标识（如 `sensor.read_soil`），逻辑规则按它匹配 |
| `capability.type` | ✅ | `sensor` / `actuator` / `interaction` / `host` |
| `capability.events` | ✅ | 能上报的事件名，数组 |
| `capability.params` | ✅ | 能接收的参数名，数组 |
| `description` | 可选 | 一句话说明，显示在属性面板 |
| `npmName` | 可选 | 发布到 npm 后填上，宿主的更新查询路由（`GET /aipi-workbench/plugins/updates`）才能查到新版；当前界面未接入该按钮 |
| `homepage` / `author` / `price` / `model` | 可选 | 展示信息 |

**注意**：`events` 与 `params` 是逻辑规则的词汇表。传感器只填 `events`，执行器只填 `params`，两者都填表示既能上报也能被控制。

## 3. 怎么分享给别人

### 方式一：放仓库里（最简单）

把 `aipi-plugin.json` 提交到你的 GitHub 仓库，然后给别人这个链接：

```
https://raw.githubusercontent.com/<你的仓库>/main/aipi-plugin.json
```

对方在工作台「插件库 → ＋ 添加插件」里粘贴链接（或仓库地址），点「安装」即可；清单由宿主读取，不执行插件代码。

### 方式二：发布成 npm 包

```bash
npm publish            # 包里根目录放 aipi-plugin.json，并填写 npmName
```

安装时对方直接填包名（工作台会经 unpkg / jsdelivr 取清单）：

```
aipi-plugin-my-soil
```

填了 `npmName` 之后，发布新版本 → 宿主 `GET /aipi-workbench/plugins/updates` 能查到新版（当前界面还没有「检查更新」按钮）。

## 4. 安装后会怎样

- 插件出现在左侧插件库，可拖到画布、插到主机的一路接口
- 属性面板显示描述、能力、事件与参数
- 逻辑面板里，它的事件可以作为触发条件，参数可以作为执行动作
- 内置插件与自装插件合并显示；自装的可通过宿主 `POST /aipi-workbench/plugins/install {remove:id}` 删除（当前界面还没有删除按钮）

## 5. 边界与约定

- **只读数据，不执行代码**：注册过程不会运行你插件里的任何脚本，也不允许清单里带可执行内容
- **同名冲突**：与内置插件同 `id` 时，已安装的会覆盖内置（方便修正官方数据，但请注意别覆盖成不兼容的定义）
- **版本升级**：改清单不算升级，必须递增 `version`，否则更新查询不会提示
- **事件与参数命名**：建议全小写 + 下划线（`person_enter`、`soil_dry`、`set_angle`），和内置插件保持一致，规则生成时更直观

## 6. 模板

仓库里有一份可直接复制的模板：`assets/templates/aipi-plugin/aipi-plugin.json`。
