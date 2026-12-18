#!/usr/bin/env node
'use strict';

/**
 * W1 最小编译器 CLI（不接 UI）：
 *   node compiler/cli.cjs <project.aipi> <plan.json> [--out <file.run>]
 * 只写 .run 与 stdout 摘要；失败非零退出且不留下输出文件。
 */

const fs = require('node:fs');
const path = require('node:path');
const { compileProject } = require('./compile-project.cjs');

function fail(message) {
    console.error('[w1-compile] ' + message);
    process.exit(1);
}

const args = process.argv.slice(2);
if (args.length < 2) {
    fail('用法: node compiler/cli.cjs <project.aipi> <plan.json> [--out <file.run>]');
}
const projectPath = path.resolve(args[0]);
const planPath = path.resolve(args[1]);
let outPath = null;
for (let i = 2; i < args.length; i += 1) {
    if (args[i] === '--out' && args[i + 1]) {
        outPath = path.resolve(args[i + 1]);
        i += 1;
    } else {
        fail('未知参数: ' + args[i]);
    }
}
if (!outPath) {
    outPath = projectPath.replace(/\.aipi$/i, '') + '.run';
}
if (outPath === projectPath || outPath === planPath) {
    fail('--out 不得覆盖输入的工程或计划文件');
}

let project;
let plan;
try {
    project = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
    plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
} catch (error) {
    fail('读取输入失败: ' + error.message);
}

let result;
try {
    result = compileProject(project, plan);
} catch (error) {
    fail((error.code || error.name) + ': ' + error.message);
}

// 只有全部校验通过后才写文件；先写临时文件再 rename，避免半成品。
const tmp = outPath + '.tmp-' + process.pid;
try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(tmp, result.bytes);
    fs.renameSync(tmp, outPath);
} catch (error) {
    try { fs.rmSync(tmp, { force: true }); } catch (_) {}
    fail('写入失败: ' + error.message);
}

const rel = path.relative(process.cwd(), outPath) || outPath;
console.log(JSON.stringify({
    ok: true,
    out: rel,
    bytes: result.bytes.length,
    sha256: result.sidecar.sha256,
    file_crc32: result.sidecar.file_crc32,
    period_ms: result.sidecar.period_ms,
    rule_id: result.sidecar.rule_id,
    compare: result.sidecar.compare,
    caps: result.sidecar.caps,
}, null, 2));
