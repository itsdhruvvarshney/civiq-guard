import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def operator_session(credentials):
    assert client.post("/api/auth/login", json=credentials).status_code == 200


def test_health_is_explicit_about_demo_and_external_integrations():
    response = client.get('/api/health')
    assert response.status_code == 200
    payload = response.json()
    assert payload['status'] == 'ok'
    assert payload['radar_connected'] is False
    assert payload['dispatch_connected'] is False
    assert 'DEMO FIXTURE' in payload['data_notice']

def test_segments_are_loaded_and_sorted_by_priority():
    response = client.get('/api/segments')
    assert response.status_code == 200
    items = response.json()['items']
    assert len(items) >= 5
    assert items[0]['risk_score'] >= items[-1]['risk_score']

def test_risk_score_endpoint_separates_confidence():
    response = client.post('/api/risk/score', json={
        'hazard': 80, 'visibility': 70, 'geometry': 60,
        'exposure': 50, 'local_evidence': 40, 'confidence': 75
    })
    assert response.status_code == 200
    payload = response.json()
    assert payload['priority_score'] == 65.0
    assert payload['evidence_confidence'] == 75
    assert 'not an accident probability' in payload['notice']

def test_geojson_screen_endpoint_returns_field_survey_caveat():
    payload = {
        'type': 'FeatureCollection',
        'features': [{'type': 'Feature', 'properties': {}, 'geometry': {
            'type': 'LineString',
            'coordinates': [[77.0, 28.0], [77.0005, 28.0], [77.0005, 28.0005]]
        }}]
    }
    response = client.post('/api/geometry/screen', json=payload)
    assert response.status_code == 200
    result = response.json()
    assert result['candidate_count'] == 1
    assert 'FIELD SURVEY REQUIRED' in result['candidates'][0]['status']
    assert 'screening evidence only' in result['notice']

def test_sos_test_record_is_explicitly_local_only():
    response = client.post('/api/incidents/sos', json={
        'segment_id': 'SEG-024',
        'severity': 'HIGH',
        'location_label': 'Demo test location',
        'details': 'Testing local review queue only'
    })
    assert response.status_code == 200
    payload = response.json()
    assert payload['source'] == 'LOCAL TEST — NO DISPATCH'
    assert 'No emergency service' in payload['notice']

def test_health_does_not_claim_yolo_when_weights_are_not_configured():
    from backend.main import ROOT
    if (ROOT / 'models' / 'yolov8n.pt').exists() and __import__('importlib').util.find_spec('ultralytics') is not None:
        return
    payload = client.get('/api/health').json()
    assert payload['yolo_available'] is False
    assert 'models/yolov8n.pt' in payload['yolo_note']

def test_intervention_quantity_update_is_persisted():
    response = client.patch('/api/interventions/1', json={'quantity': 3})
    assert response.status_code == 200
    assert response.json()['quantity'] == 3
    assert response.json()['estimated_cost_inr'] == 55500

def test_report_export_returns_a_csv_file():
    response = client.get('/api/reports/export.csv')
    assert response.status_code == 200
    assert 'text/csv' in response.headers['content-type']
    assert 'segment_id,road,km_start' in response.text
