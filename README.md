# 颌面手术 3D 演示（skull3d）

**在线体验：https://zhangzhazha379.github.io/maxillofacial-surgery-3d/** （电脑或手机浏览器直接打开，推荐 Chrome / Edge）

可交互的颅骨 3D 手术示意网页：大正颌、小正颌、磨骨、正畸。截骨线、骨块移动量都可以用滑块手动调整，也可以一键播放分步演示动画（带中文字幕）。

## 直接使用

- **`docs/index.html`**：完整版单文件网页（约 4 MB，也就是在线体验的那个页面），下载后双击即可用 Chrome / Edge 打开，**离线可用**。
- 本地运行 `cd web && npm install && node build.mjs` 后，`dist/` 里会生成同样的 `颌面手术3D演示.html`。
- 鼠标：左键拖动旋转、滚轮缩放、右键平移；手机：单指旋转、双指缩放 / 平移。

## 试用版（发给别人试用）

- **试用版**（运行 `node build.mjs --demo` 生成 `dist/颌面手术3D演示_试用版.html`）：每组只开放一个术式（Le Fort I、上颌前部根尖下截骨、下颌角长曲线截骨、正畸），其余显示为「完整版」锁定卡片；只有方案全部由开放术式组成的「一键矫正演示」可用（目前只有露龈笑）。
- 3D 画面里平铺水印（直接画进 WebGL 画面，截图、录屏都会带上），页眉有试用版标签，页脚写联系方式；禁用了右键菜单和文字选择。
- 锁定术式的截骨与移动代码在构建时就被删掉，不在试用版文件里，改开关也恢复不了完整版。
- 水印文字、联系方式、开放哪些术式写在 `web/demo.config.json` 里（该文件不上传；首次使用先复制 `web/demo.config.example.json` 并改名），改完运行：

```powershell
cd web
node build.mjs --demo
```

- 注意：网页文件本身总能被转发，试用版的保护靠水印和功能删减；会写代码的人仍能改掉页面上的水印文字，但拿不到被删掉的术式。颅骨模型是 CC BY-SA，页脚署名需保留。

## 页面功能

| 分组 | 术式 | 可调参数 |
|---|---|---|
| 大正颌 | 上颌 Le Fort I 型截骨 | 前移/后退、上抬/下降、左右、殆平面旋转、Cant、中线旋转；单做上颌时下颌自动旋转 |
| | 下颌升支矢状劈开 BSSO | 前移/后退、前牙区上下、旋转、中线平移、水平旋转 |
| | 颏成型 | 前移/后退、延长/缩短、左右、旋转 |
| 小正颌 | 上颌前部根尖下截骨（拔 14、24） | 后退量、上抬、内收倾斜 |
| | 下颌前部根尖下截骨（拔 34、44） | 后退量、上下、内收倾斜 |
| 磨骨 | 颧骨颧弓缩小（L 型截骨 + 颧弓根截骨） | 颧骨体内收、颧弓根内推、上提、去除骨条宽度 |
| | 下颌角长曲线截骨（可延伸至颏部 = 下颌角环切） | 截骨量、起点高度、下颌下缘截骨量 |
| | 下颌外板磨削（劈外板） | 去除厚度 |
| 正畸 | 托槽 + 弓丝排齐、拔牙内收 | 排齐进度、内收量、显示托槽 |

- 每个术式卡片：开关（显示截骨线）、「演示」分步动画、步骤按钮（设计 / 截骨 / 就位 / 固定）、复位。
- 每组「演示全流程」按顺序播放整组手术。
- 「边缘平整」（默认开）：每个术式到「固定」阶段后，截骨线两侧约 7 mm 内的骨面相互融合，台阶、缝隙和截骨面消失，呈术后修整后的平滑轮廓；关掉可看到原始截骨边缘（shaders.js 顶点着色器 `uSegM/uSegSm`）。
- 「术前」页签：用滑块自定义术前骨骼位置（上颌前后/垂直/偏斜，下颌前后/偏斜/旋转/开合，颏部前后/长短，双颌前突，颧骨与下颌角外扩），「一键矫正演示」按当前畸形自动生成方案（逻辑在 procs.js 的 `PREOP_PARAMS` / `preopBumps` / `autoPlan`）。
- 术前形态：正常、骨性 III 类（地包天）、骨性 II 类（下颌后缩）、双颌前突（嘴凸）、露龈笑、偏颌、宽面方颌；「一键矫正演示」按预设方案播放。
- 显示选项：截骨线、术前对比（青色轮廓 = 术前位置，红色 = 去除的骨块）、钛板、分块着色、透视（看牙根）、自动旋转；左下角视角按钮；右上角比例尺（mm）。

## 目录结构

```
skull3d/
  data/src_obj/        BodyParts3D 原始 OBJ（颅骨各骨块 + 28 颗牙）
  data/mesh/           体素重建后的水密网格（remesh.py 输出）
  data/mesh_adj/       解剖修正后的网格（牙根长度修正、颏部加高 6 mm）
  data/ao/             Blender 烘焙的顶点 AO
  build/remesh.py      OBJ → 水密网格（libigl 绕数 + marching cubes）
  build/bl_bake_ao.py  Blender（Cycles）烘焙环境光遮蔽
  build/pack.py        解剖修正 + 标志点 + 钛板螺钉位置 + 压缩打包 → web/src/skulldata.js
  build/bl_views.py, overlay.py  带毫米网格的正交参考图（核对标志点用）
  web/src/             网页源码（three.js）
    procs.js           ★ 截骨线位置(CUT)、旋转中心(ANAT)、术式参数/字幕(PROC_DEFS)、术前形态(PRESETS)
    shaders.js         逐像素截骨分块、截骨面（松质骨）渲染、截骨线、术前轮廓
    main.js / ui.js / hardware.js   场景与动画、界面、钛板 / 托槽 / 弓丝
    template.html      页面布局与样式
  dist/                构建结果
```

## 修改与重新构建

只改网页（字幕、参数范围、截骨线位置、配色）：

```powershell
cd web
node build.mjs
```

从模型开始重建（一般不需要）：

```powershell
cd <仓库根目录>
python build/remesh.py mandible teeth cranium
python build/pack.py
cd web; node build.mjs
```

AO 烘焙命令见 `build/bl_bake_ao.py` 文件头（Blender 4.3，参数为输出目录 + 各 PLY 路径）；烘焙后再跑一次 `pack.py`。

## 坐标与解剖说明

- 单位 mm；x = 患者左侧，y = 上，z = 前。
- 原始模型的下前牙牙根过长（几乎到颏下缘），已按常见成人牙长修正牙根，并把下颌前部下缘加高 6 mm，以便放下颏成型与根尖下截骨线。
- 截骨线位置为典型示意：Le Fort I 在尖牙根尖上方约 5 mm；BSSO 内侧水平截骨在下颌小舌上方、颊侧垂直截骨在 6/7 之间；颏成型在下前牙根尖下方约 5 mm。

## 版权与许可

- **代码**（`web/src/`、`build/` 等）：© 2026 zhangzhazha379，保留所有权利。仓库公开仅供查看与体验，未经作者书面许可不得复制、修改、再发布或用于商业用途。
- **颅骨模型数据**（`data/` 及由其生成的 `web/src/skulldata.js`、页面内嵌模型）：来自 BodyParts3D © The Database Center for Life Science（DBCLS），按 [CC BY-SA 2.1 Japan](https://creativecommons.org/licenses/by-sa/2.1/jp/) 使用；本项目对其做了网格重建与牙根、颏部修正，衍生模型同样按 CC BY-SA 2.1 JP 共享，复用时须保留署名。
- 第三方库：three.js（MIT）、fflate（MIT）、esbuild（MIT，仅构建时使用）。
- 本页面为示意动画，仅用于医患沟通与科普，不构成诊疗建议，具体手术方案以医生面诊及影像设计为准。
