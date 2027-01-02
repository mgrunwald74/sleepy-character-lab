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

网页默认加载约 3.8 MiB 的模型与光照资源。下载期间可以左右拖动查看 36 帧环绕预览，进入 3D 后保留旋转角度。页面同时下载最多三个分片，按已接收字节更新进度。单片连续 15 秒未收到数据会自动重试，最多重试两次。

- 默认模式保留面部与睫毛网格，简化身体、发丝、绒饰及鞋履，压缩贴图。点击「高清」或打开[原版 3D](https://sleepy-ivory.pages.dev/?hd=1) 加载原始模型和材质（约 69 MiB）。
- 两种模式的「下载 GLB」均提供已校验的 V4.6 原件。默认模式点击后才会额外传输约 67 MiB。
- `npm run build:pages` 从离线页提取已校验的资源，使用 meshoptimizer、sharp 生成网页资源。更换模型时同步更新分享封面 `cover.jpg` 和预览 `orbit.webp`（6×6 帧，从正面开始每帧增加 10°）。发布时只上传生成的 `dist/`。

```sh
npm run build:pages
npx wrangler pages deploy dist --project-name sleepy-ivory --branch main
```

## 测试与可选的网格重建

`npm test` 验证单版页面、网格、材质和发丝。几何回归测试从 Git 历史提交 `ae073b9` 读取中间输入，首次从 GLB 创建页面时也从该输入计算发丝走向。各阶段目录只保留共用模块、重建和测试代码。

`npm run refine` 从 Git 历史提交 `23d6a21` 读取源模型，在临时目录完成面部、脚部、绒饰和贴图处理，核对 V4.6 成品摘要。也可用 `npm run refine -- /path/to/source.glb /path/to/result.glb` 指定原始输入和未占用的输出路径。完整重建使用 Node.js 24 和 FFmpeg 8.1.1。不同的 PNG 编码器可能改变文件摘要。
