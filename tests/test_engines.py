import pytest
from backend.engines import calculate_risk_score, menger_radius, screen_geojson_curves

def test_risk_score_uses_project_weights():
    score = calculate_risk_score({
        "hazard": 100,
        "visibility": 80,
        "geometry": 60,
        "exposure": 40,
        "local_evidence": 20,
    })
    assert score == 70.0

def test_menger_radius_for_right_triangle():
    # Circumradius for a 3-4-5 right triangle is 2.5 m.
    assert menger_radius((0, 0), (3, 0), (0, 4)) == pytest.approx(2.5)

def test_menger_radius_skips_collinear_points():
    assert menger_radius((0, 0), (1, 1), (2, 2)) is None

def test_geojson_screening_marks_candidates_as_field_survey_only():
    data = {
        "type": "FeatureCollection",
        "features": [{"type": "Feature", "properties": {}, "geometry": {
            "type": "LineString",
            "coordinates": [[77.0, 28.0], [77.0005, 28.0], [77.0005, 28.0005]]
        }}]
    }
    result = screen_geojson_curves(data)
    assert result["processed_triplets"] == 1
    assert result["candidate_count"] == 1
    assert result["candidates"][0]["status"] == "FIELD SURVEY REQUIRED"


def test_risk_score_rejects_missing_component():
    with pytest.raises(KeyError):
        calculate_risk_score({"hazard": 20})
