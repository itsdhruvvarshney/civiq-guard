# Screening methodology

## Scan and associate

The private workspace accepts clips from authorised outward-facing cameras and optional CSV or GPX. It normalizes offset-aware GPS and capture timestamps. Nearest-segment matching uses reported positioning accuracy, distance to the line and separation from the second nearest segment. Frames with insufficient location evidence remain unmatched. Operators can pixelate derived evidence and set retention. Viewer accounts cannot fetch the original or unredacted derived images. The jury optics exercise accepts generated frames and a synthetic GPS trace. Software photometry on those frames is separate from the scenario's simulated detector output.

## A. Road-user detection

Local YOLOv8n with ByteTrack samples supported road users at 5–10 frames per second, limited by source FPS. The workflow records class labels, confidence, image-space boxes and tracker IDs when available. Persistent close image-space pairs within the ROI may produce a potential conflict candidate. Geometry and motion remain image-space indicators. Human verification is required. The application informs the operator when the packages or approved weights are missing. There is no face or number-plate recognition.

## B. Visibility

OpenCV summarizes luminance, underexposure, bright low-saturation pixels, patch contrast and Laplacian variance. The prototype visibility index weights underexposure at 55%, bright-pixel ratio at 25% and insufficient contrast at 20%. The configurable flag cutoff applies during local night hours. Camera exposure, compression and headlight position affect this metric. A site assessment is needed for illumination or glare certification.

## C. Geometry

The GeoJSON engine evaluates successive valid triplets through three-point Menger curvature after a local metric approximation. It skips degenerate triangles. Reported classifications identify candidates for a field survey. Sparse linework, GPS error, grade, banking and resurfacing can change practical interpretation.

## Prioritise and verify

The default assessment uses exposure, conflicts, radar speed, visibility and curves with weights 20, 25, 25, 18 and 12 respectively. Reassessment normalizes over available positive weights. Coverage compares available with configured weight, and the separate confidence indicator is bounded by coverage and sample support. Historical Stage 1 scenario assessments retain their original inputs until reassessed. A score is a prioritisation index.

Speed P85 is a nearest-rank statistic for samples with at least 20 readings. Before and after comparisons display sample sizes, missing evidence and provenance. Comparable traffic, lane geometry, exposure and sensor uptime still require field verification.
