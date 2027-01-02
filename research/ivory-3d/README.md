# Ivory 3D · V4.6

[在线体验](https://sleepy-ivory.pages.dev/) · [下载单文件演示](https://github.com/sleepy-zone/sleepy-character-lab/raw/refs/heads/main/research/ivory-3d/Ivory-V4.6.html) · [面部与眼神](v46/README.md)

下载 `Ivory-V4.6.html`，用支持 WebGL 2 和 DecompressionStream 的浏览器打开。仓库内的 `viewer.html` 也会进入同一页面。模型、材质、灯光数据、发丝和 Three.js 均已内嵌。

- 拖动旋转或俯仰，滚轮或双指缩放，按住 Shift 拖动可上下平移。方向键每次转动 5°，空格播放或暂停。
- 顶部可选正面和左右 45°、60°、70°、90°。底部切换全身、面部、鞋履等镜头，以及柔光和侧光。灰模可检查网格形状。
- 「下载 GLB」导出 `Ivory-Refined-V4.6.glb`。模型包含静态几何、法线和贴图。虹膜视差、角膜反射、实时细发丝和摄影棚光照由网页计算。

## 导出与打包

在本目录使用 Node.js 22 或以上版本。导出 GLB 只需 Node.js，打包使用锁文件指定的依赖。

```sh
node extract.mjs
npm ci
npm run build
```

`npm run build` 从单文件网页读取已校验的模型和渲染数据。也可以运行 `npm run build -- ./Ivory-Refined-V4.6.glb` 从导出的模型重新烘焙光照。模型 SHA-256 为 `f5b07e9474a35cffac58a76701f75f1544efe6be628215f66123e3a40a527dd5`。

## Cloudflare Pages

`npm run build:pages` 校验同一份离线资源，把压缩数据切成最大 8 MiB 的文件，输出到 `dist/`。网页会并行下载，失败的分片自动重试一次。首次打开约需下载 69 MiB。更换模型时应同步更新 `cover.jpg`。发布时只上传 `dist/`。

```sh
npm run build:pages
npx wrangler pages deploy dist --project-name sleepy-ivory --branch main
```

## 测试与可选的网格重建

`npm test` 验证单版页面、网格、材质和发丝。几何回归测试从 Git 历史提交 `ae073b9` 读取中间输入，首次从 GLB 创建页面时也从该输入计算发丝走向。各阶段目录只保留共用模块、重建和测试代码。

`npm run refine` 从 Git 历史提交 `23d6a21` 读取源模型，在临时目录完成面部、脚部、绒饰和贴图处理，核对 V4.6 成品摘要。也可用 `npm run refine -- /path/to/source.glb /path/to/result.glb` 指定原始输入和未占用的输出路径。完整重建使用 Node.js 24 和 FFmpeg 8.1.1。不同的 PNG 编码器可能改变文件摘要。
