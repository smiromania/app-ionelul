# Video upscaling models

Real-ESRGAN compact models (SRVGGNetCompact) by Xintao Wang et al., BSD 3-Clause
License (https://github.com/xinntao/Real-ESRGAN), exported to ONNX (opset 17,
float32, any input size) from the release weights
(https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0).

- `realesr-general-x4v3.onnx` - 4x upscaling for live action, 32 layers
  (from `realesr-general-x4v3.pth`, sha256 8dc7edb9…6292).
- `realesr-animevideov3.onnx` - 4x upscaling for animation and cartoons,
  16 layers, about twice as fast (from `realesr-animevideov3.pth`,
  sha256 b8a83768…b75d).

Input `input`: float32 RGB in [0, 1], shape [1, 3, H, W]. Output `output`:
[1, 3, 4H, 4W]. The export matched PyTorch to within 4e-6.

Used by the video upscaler; served from this site so videos never depend on a
third-party CDN.
