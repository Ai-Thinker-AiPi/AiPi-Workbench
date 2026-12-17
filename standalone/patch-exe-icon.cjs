'use strict';

/**
 * Build helper: embed the requested brand icon (renderer/app-icon.ico) and version info into
 * the copied Electron executable via rcedit (devDependency, ESM loaded with dynamic import).
 * Called by build-dist.cjs: node patch-exe-icon.cjs <exe> <ico> <version>
 */
(async () => {
    const [, , exePath, icoPath, version] = process.argv;
    if (!exePath || !icoPath) throw new Error('usage: node patch-exe-icon.cjs <exe> <ico> <version>');
    const { rcedit } = await import('rcedit');
    const v = String(version || '0.1.0');
    const fileVersion = /^\d+(\.\d+){3}$/.test(v) ? v : v + '.0';
    await rcedit(exePath, {
        icon: icoPath,
        'file-version': fileVersion,
        'product-version': fileVersion,
        'version-string': {
            CompanyName: '安信可 Ai-Thinker',
            FileDescription: '小安派工作台 · AiPi Workbench',
            ProductName: 'AiPi Workbench',
            InternalName: 'AiPiWorkbench',
            OriginalFilename: 'AiPi-Workbench.exe',
            LegalCopyright: 'Ai-Thinker',
        },
    });
    console.log('[patch-exe-icon] icon/version embedded: ' + exePath);
})().catch((error) => { console.error('[patch-exe-icon] failed: ' + (error && error.stack || error)); process.exit(1); });
