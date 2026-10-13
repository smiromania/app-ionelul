# Behaviour analysis model

`behaviour_temporal.onnx` - the temporal CNN from a bachelor thesis on detecting
ADHD-like behaviour from face video (used by the behaviour analysis demo). Input: five
112 px face crops stacked as 15 channels, ImageNet-normalised
(`frames`, 1 x 15 x 112 x 112); output: the sigmoid probability (`prob`).

Exported from the PyTorch checkpoint `cnn_temporal_foarte_bun.pt`
(best validation AUC 0.771) with `torch.onnx.export`, opset 17. Its output
matches PyTorch to the last digit on the same input.

The first convolution is widened from 15 to 16 input channels (a zero
channel, with the input padded to match inside the graph), which changes no
result: ONNX Runtime's WebGPU backend (1.30) computes a 15-channel
convolution wrongly.

Served from this site so videos never depend on a third-party CDN.
