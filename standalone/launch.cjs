'use strict';

/**
 * 启动器：在普通用户机器上等同于 `electron .`。
 *
 * 本机 agent 会话里的 Windows 沙箱会让 Electron 以默认 sandbox 启动时立即崩溃，
 * 因此允许用 AIPI_NO_SANDBOX=1（或 AIPI_WORKBENCH_DEV=1）显式加上 --no-sandbox；
 * 默认不会给产品关掉 sandbox。测试用的隔离 userData 由 smoke-test.cjs 设置。
 */
const { spawn } = require('node:child_process');
const electronPath = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE; // 确保以 Electron（而不是 Node）模式启动
const args = [];
if (process.env.AIPI_NO_SANDBOX === '1' || process.env.AIPI_WORKBENCH_DEV === '1') args.push('--no-sandbox');
args.push('.');
args.push(...process.argv.slice(2));

const child = spawn(electronPath, args, { cwd: __dirname, env, stdio: 'inherit', windowsHide: false });
child.on('exit', (code, signal) => { process.exit(code === null ? 1 : code); });
child.on('error', (error) => { console.error('[aipi-workbench] 启动 Electron 失败：' + (error.message || error)); process.exit(1); });
