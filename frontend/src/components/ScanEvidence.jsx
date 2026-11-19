import { useEffect, useState } from 'react';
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

  useEffect(() => {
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

  const { quality, detections, model } = scan;
  const ran = scan.scanStatus === 'inference_completed';
  return <div className="stack">
    <div className="section-bar"><div><h2>Image evidence</h2><p>{scan.supportedDomain}</p></div><span className="badge">{ran ? 'Inference completed' : 'Technical measurements'}</span></div>
    <div className="scan-layout">
      <div className="scan-frame">
        {url ? <svg role="img" aria-label="Uploaded scan with optional candidate detection boxes" viewBox={`0 0 ${quality.width} ${quality.height}`}>
          <image href={url} width={quality.width} height={quality.height} />
          {boxes && detections.map(({ bbox }, index) => <rect key={index} x={bbox.x1} y={bbox.y1} width={bbox.x2 - bbox.x1} height={bbox.y2 - bbox.y1} fill="none" stroke="#74f4ba" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />)}
        </svg> : <p>{imageError ? 'The original image could not be loaded.' : 'Loading original image…'}</p>}
      </div>
      <div className="stack">
        <dl className="facts">
          <div><dt>Dimensions</dt><dd>{quality.width} × {quality.height} px</dd></div>
          <div><dt>File size</dt><dd>{quality.bytes.toLocaleString()} bytes</dd></div>
          <div><dt>Mean intensity</dt><dd>{quality.meanIntensity}</dd></div>
          <div><dt>Intensity spread</dt><dd>{quality.intensityStdDev}</dd></div>
          <div><dt>Edge variance</dt><dd>{quality.laplacianVariance}</dd></div>
          <div><dt>Processing time</dt><dd>{scan.processingTime} s</dd></div>
        </dl>
        <p className="muted">Intensity and edge measurements describe image pixels only.</p>
        <p className="muted">Image SHA-256 <code className="fingerprint">{scan.sha256}</code></p>
        {ran ? <div className="stack">
          <p>Checkpoint <strong>{model.checkpoint}</strong></p>
          <p className="muted">Candidate detections use the configured checkpoint. Clinical interpretation requires a qualified reviewer.</p>
          {detections.length > 0 ? <><button className="button secondary fit" onClick={() => setBoxes(value => !value)}>{boxes ? 'Hide' : 'Show'} candidate boxes</button><ul>{detections.map((item, index) => <li key={index}>{item.class} · {(item.confidence * 100).toFixed(1)}% model score</li>)}</ul></> : <p>The configured model returned zero candidate boxes.</p>}
        </div> : <p className="notice">{scan.scanStatus === 'inference_failed' ? 'The configured checkpoint did not complete inference.' : 'A domain-specific detector is required for model findings.'}</p>}
      </div>
    </div>
  </div>;
}
