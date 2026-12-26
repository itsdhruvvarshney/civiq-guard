import type { LatLngBounds } from 'leaflet'
import type { CurveScreen } from './domain'
type Input = GeoJSON.Feature | GeoJSON.FeatureCollection
type RoadLine = { featureIndex: number; lineIndex: number; coordinates: number[][] }
import { useEffect } from 'react'
import { CircleMarker, Popup, useMap } from 'react-leaflet'

export function getGeoJSONLineSets(geojson: Input) {
  if (!geojson) return []
  const features = geojson.type === 'FeatureCollection' ? geojson.features || [] : [geojson]
  const lineSets: RoadLine[] = []
  features.forEach((feature, featureIndex) => {
    const geometry = feature.geometry
    if (!geometry) return
    if (geometry.type === 'LineString')
      lineSets.push({ featureIndex, lineIndex: 0, coordinates: geometry.coordinates || [] })
    if (geometry.type === 'MultiLineString')
      (geometry.coordinates || []).forEach((coordinates, lineIndex) =>
        lineSets.push({ featureIndex, lineIndex, coordinates }),
      )
  })
  return lineSets.filter((line) => line.coordinates.length >= 2)
}

export function FitGeoBounds({ bounds }: { bounds: LatLngBounds }) {
  const map = useMap()
  useEffect(() => {
    if (bounds) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 })
  }, [map, bounds])
  return null
}

export function CurveCandidateMarkers({
  geojson,
  candidates,
}: {
  geojson: Input
  candidates: CurveScreen['candidates']
}) {
  const lines = getGeoJSONLineSets(geojson)
  return (
    <>
      {(candidates || []).map((candidate, index) => {
        const line = lines.find(
          (item) =>
            item.featureIndex === candidate.feature_index && item.lineIndex === candidate.line_index,
        )
        const coordinate = line?.coordinates?.[candidate.point_index]
        if (!coordinate) return null
        return (
          <CircleMarker
            key={`${candidate.feature_index}-${candidate.line_index}-${candidate.point_index}-${index}`}
            center={[coordinate[1], coordinate[0]]}
            radius={7}
            pathOptions={{ color: '#fff', weight: 2, fillColor: '#e24a3a', fillOpacity: 0.95 }}
          >
            <Popup>
              <strong>{candidate.classification}</strong>
              <br />
              Estimated radius: {candidate.estimated_radius_m} m<br />
              Field survey required
            </Popup>
          </CircleMarker>
        )
      })}
    </>
  )
}
