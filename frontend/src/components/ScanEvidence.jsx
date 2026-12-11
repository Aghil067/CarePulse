import { useEffect, useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import API from '../services/api';

export const domains = ['Chest X-Ray', 'Skin Lesion', 'Wound Scan'];

export async function analyzeScan(file, domain) {
  const form = new FormData();
  form.append('image', file);
  form.append('domain', domain);
  return (await API.post('/ai/image-analysis', form)).data;
}

export default function ScanEvidence({ scan }) {
  const [url, setUrl] = useState('');
  const [imageError, setImageError] = useState(false);
  const [boxes, setBoxes] = useState(true);
  const [viewMode, setViewMode] = useState('original');

  useEffect(() => {
    setViewMode('original');
    const controller = new AbortController();
    let localUrl;
    setUrl('');
    setImageError(false);
    API.get(`/ai/scans/${scan.scanId}`, { responseType: 'blob', signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      localUrl = URL.createObjectURL(data);
      setUrl(localUrl);
    }).catch(() => { if (!controller.signal.aborted) setImageError(true); });
    return () => {
      controller.abort();
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [scan.scanId]);

  const { quality, detections, model, assessment, histogram, previews } = scan;
  const ran = scan.scanStatus === 'inference_completed';

  const viewTabs = [
    ['original', 'Original', url],
    ['clahe', 'Contrast (CLAHE)', previews?.clahe],
    ['edges', 'Edge Map', previews?.edges],
    ['luminance', 'Luminance Map', previews?.luminanceMap],
  ].filter(([, , src]) => Boolean(src) || viewMode === 'original');

  const activeSrc = viewMode === 'clahe'
    ? previews?.clahe
    : viewMode === 'edges'
      ? previews?.edges
      : viewMode === 'luminance'
        ? previews?.luminanceMap
        : url;

  return (
    <div className="stack">
      <div className="section-bar">
        <div>
          <h2>Image evidence</h2>
          <p>{scan.supportedDomain}</p>
        </div>
        <div className="button-row">
          {assessment?.sharpnessLabel && <span className="badge">{assessment.sharpnessLabel}</span>}
          {assessment?.exposureLabel && <span className="badge">{assessment.exposureLabel}</span>}
          <span className="badge">{ran ? 'YOLO inference completed' : 'OpenCV Technical Analysis'}</span>
        </div>
      </div>

      {previews && (
        <div className="scan-view-tabs" role="tablist" aria-label="Image inspection views">
          {viewTabs.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={viewMode === id}
              className={viewMode === id ? 'active' : ''}
              onClick={() => setViewMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="scan-layout">
        <div className="scan-frame">
          {activeSrc ? (
            <svg role="img" aria-label="Uploaded scan with optional candidate detection boxes" viewBox={`0 0 ${quality.width} ${quality.height}`}>
              <image href={activeSrc} width={quality.width} height={quality.height} />
              {viewMode === 'original' && boxes && detections.map(({ bbox }, index) => (
                <rect key={index} x={bbox.x1} y={bbox.y1} width={bbox.x2 - bbox.x1} height={bbox.y2 - bbox.y1} fill="none" stroke="#74f4ba" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
              ))}
            </svg>
          ) : (
            <p>{imageError ? 'The original image could not be loaded.' : 'Loading original image…'}</p>
          )}
        </div>

        <div className="stack">
          <dl className="facts">
            <div><dt>Dimensions</dt><dd>{quality.width} × {quality.height} px {assessment?.aspectRatio ? `(${assessment.aspectRatio})` : ''}</dd></div>
            <div><dt>File size</dt><dd>{quality.bytes.toLocaleString()} bytes</dd></div>
            <div><dt>Mean intensity</dt><dd>{quality.meanIntensity}</dd></div>
            <div><dt>Intensity spread</dt><dd>{quality.intensityStdDev} {assessment?.contrastLabel ? `· ${assessment.contrastLabel}` : ''}</dd></div>
            <div><dt>Edge variance</dt><dd>{quality.laplacianVariance}</dd></div>
            {assessment?.colorMode && <div><dt>Color mode</dt><dd>{assessment.colorMode}</dd></div>}
            <div><dt>Processing time</dt><dd>{scan.processingTime} s</dd></div>
          </dl>

          {histogram?.length > 0 && (
            <div className="inset stack">
              <h3>Pixel intensity distribution</h3>
              <div style={{ width: '100%', height: 130 }}>
                <ResponsiveContainer>
                  <BarChart data={histogram} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <XAxis dataKey="range" hide />
                    <YAxis tick={{ fontSize: 10, fill: '#50665f' }} unit="%" />
                    <Tooltip formatter={value => [`${value}%`, 'Pixels']} labelFormatter={label => `Intensity ${label}`} />
                    <Bar dataKey="pct" fill="#176d61" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <p className="muted">Image SHA-256 <code className="fingerprint">{scan.sha256}</code></p>
          {ran ? (
            <div className="stack">
              <p>Checkpoint <strong>{model.checkpoint}</strong></p>
              <p className="muted">Candidate detections use the configured checkpoint. Clinical interpretation requires a qualified reviewer.</p>
              {detections.length > 0 ? (
                <>
                  <button className="button secondary fit" onClick={() => setBoxes(value => !value)}>{boxes ? 'Hide' : 'Show'} candidate boxes</button>
                  <ul>{detections.map((item, index) => <li key={index}>{item.class} · {(item.confidence * 100).toFixed(1)}% model score</li>)}</ul>
                </>
              ) : (
                <p>The configured model returned zero candidate boxes.</p>
              )}
            </div>
          ) : (
            <p className="notice">
              {scan.scanStatus === 'inference_failed'
                ? 'The configured checkpoint did not complete inference.'
                : 'Showing OpenCV CLAHE contrast, Laplacian edge map, luminance map, and pixel quality metrics. Optional YOLO bounding-box weights are unconfigured.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
