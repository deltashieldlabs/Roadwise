# Bundled on-device models

These model files are downloaded only when Roadwise Driving Mode starts. Camera frames and detections stay on this device.

## Potholes and road damage

- Source: [SafeVixAI/pothole-detector-yolov8n](https://huggingface.co/SafeVixAI/pothole-detector-yolov8n)
- Revision: `62861c3bb2b19db21f5fd71283680bbdb21fd07b`
- File: `potholes.onnx` (`pothole.onnx` from the source repository)
- Classes: pothole, crack, manhole
- Input/output contract: 640 × 640 RGB input; output `[1, 7, 8400]`
- License: MIT, included as `potholes-LICENSE.txt`
- The model card warns that its validation used the training image split. Results are experimental and may include misses or false alerts.

## Road-sign categories

- Source: [Infra Intelligence Road Sign YOLOX-Tiny](https://huggingface.co/infra-intelligence/road-sign-yolox-tiny)
- Revision: `35c7a19a781f6b2d55e60d5aec42dd750569599b`
- File: `road-signs.onnx`
- Categories: guide, warning, regulatory, indication, supplementary; `hard_negative` is discarded
- Input/output contract: RGB float input `[1, 3, 736, 1280]`; outputs `[200, 4]` boxes and `[200, 6]` scores
- License: Apache-2.0; see `road-signs-LICENSE.txt`, `road-signs-NOTICE.txt`, and `Apache-2.0.txt`
- The model is trained on Japanese road imagery and is **not validated for Indian road signs**. Category cues are advisory only; this model does not read sign text or confirm the sign's meaning.

## Usage limitations

The models are not a safety system and must not be used to guide steering, braking, or driving decisions. Keep attention on the road and follow posted signs and traffic rules.

The worker only loads the same-origin `potholes.onnx` and `road-signs.onnx` files from the app's `models` directory. It rejects remote model URLs and checkpoint formats such as `.pt`; do not load unreviewed checkpoints directly in Roadwise.
