# Face models

Google MediaPipe models, Apache License 2.0
(https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector,
https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker).

- `blaze_face_full_range.tflite` - face detector for faces near and far
  (used by Blur faces).
- `face_landmarker.task` - 478 face landmarks (used by Passport photo to
  find the chin and eyes).

Served from this site so photos never depend on a third-party CDN.
