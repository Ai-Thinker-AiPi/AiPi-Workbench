'use strict';

/**
 * `npm run dev`：开发预览启动器。等同于 `npm start`，但自动给 Electron 加 `--no-sandbox`。
 *
 * 这台机器上 Electron 44.11.5 的 Chromium sandbox 启动会崩溃（exit -2147483645 / 0x80000003），
 * 所以开发预览默认走 no-sandbox；产品原始入口 `AiPi-Workbench.exe` 与 `npm run start:direct`
 * 仍保持不关闭 sandbox。
 *
 * 隔离 userData 仍可用 AIPI_WORKBENCH_USER_DATA 覆盖；不设置时使用默认 %APPDATA%\aipi-workbench。
 */
process.env.AIPI_NO_SANDBOX = '1';
require('./launch.cjs');
