# Ivory 360° 角色展示调研 · V4-A.6

[下载离线演示（ZIP，约 1.6 MB）](https://github.com/sleepy-zone/sleepy-character-lab/raw/refs/heads/main/research/demo/Ivory-360.zip) · [本地单文件网页](demo/Ivory-360.html) · [实现与测量记录](ivory-360-v4a/README.md)

[![Ivory V4-A.6 全身环绕展示](demo/orbit.gif)](demo/Ivory-360.zip)

解压后用支持 H.264 的浏览器打开 `Ivory-360.html`。网页内含 V4-A.6 的无声成片，无需联网或安装角色工坊。原片为 400 × 960、48 fps，每圈 384 帧、8 秒。上面的预览动图为 12 fps。

- 横向拖动旋转，左右方向键逐帧移动。空格播放或暂停，Home 复位。
- 「面部」回到正面并放大脸部，「鞋履」按当前角度放大双鞋，「背面」显示 180° 全身。滚轮调节缩放，放大后上下拖动平移。
- 右上角可选 1×、0.5× 或 0.25×。建议慢放查看侧脸发丝、前脚交错和细跟露出的瞬间。

## 这次调研的结论

V4-A.6 从 16 个固定视角生成 192 帧，先处理前后脚的遮挡、侧脸与发丝的重叠，再校准肩线与裙摆高度。最后从两个方向预测中间画面，合成 384 帧的完整回环。

在未压缩画面中，16 个固定视角的可见肩线高度极差为 1 像素，整圈裙摆边缘高度极差为 0.119 像素。这两项测量用于检查身体起伏。放大后，遮挡交界处的发丝和绒饰仍可能偏软。

[原始案例](https://x.com/bei351009016/status/2135679947071197471)启发了这项水平环绕实验。画面由固定视角的二维序列驱动，角度按帧序分配。单张正面参考无法验证侧背面与遮挡区域的真实形状。演示尚未集成到角色工坊，不支持自由俯仰或导出三维网格。

## 文件和重建

- [demo/](demo/) 提供最终版网页、单文件 ZIP 和动图。在本目录运行 `node demo/build.mjs` 即可刷新它们。脚本优先读取本地最终 MP4，也可从现有网页读取内嵌视频。需要 Node.js、FFmpeg、ffprobe 和 zip。
- [ivory-360-v4a/](ivory-360-v4a/) 保存 V4-A.6 的补帧、校正和复核工具。原始素材与实验输入仅保存在本机，不随仓库分发。
- [校验清单](checksums.sha256) 覆盖仓库里的三个成品。在本目录运行 `shasum -a 256 -c checksums.sha256` 可验证文件完整性。

## Ivory 3D 模型 · V4.6

[在线体验](https://sleepy-ivory.pages.dev/) · [下载单文件离线演示（约 92 MiB）](https://github.com/sleepy-zone/sleepy-character-lab/raw/refs/heads/main/research/ivory-3d/Ivory-V4.6.html) · [操作与构建说明](ivory-3d/README.md)

在浏览器中打开下载的 HTML 即可自由旋转、俯仰和缩放。可切换到面部、袖口、鞋履和前后脚镜头查看细节，点击右上角「下载 GLB」导出 V4.6 模型。

## 丝袜材质调研

[Filament Cel 第五版 · 月白樱花](hosiery-cel-study/README.md) · [离线演示](hosiery-cel-study/Filament-Cel.html) · [新旧袜面对比](hosiery-cel-study/knit-cycle.mp4) · [穿袜与脱袜同步预览](hosiery-cel-study/toe-cycle.mp4) · [轮廓前后对比](hosiery-cel-study/Contours.html) · [写实与动漫](hosiery-cel-study/Filament-Cel.html#pair/split) · [Filament II 写实版](hosiery-study/README.md)

第五版的织纹和加固带随脚趾屈伸移动。趾背拉紧时透光增加，趾根的织物受压时形成细褶。打开离线演示，选「袜尖」再点「屈伸」。拖动进度条暂停，用「袜面褶皱」调节褶皱强度，也可以切换俯视、斜视和穿脱袜。
