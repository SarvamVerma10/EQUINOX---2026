'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraUpload, type CameraUploadHandle } from '../components/CameraUpload';
import { apiClient } from '../services/apiClient';
import type { AnalysisResponse } from '../types/api';

interface Guide {
  id?: string;
  guideName?: string;
  localityName?: string;
  issuingAuthority?: string;
  version?: string;
  effectiveDate?: string;
  isDemo?: boolean;
  isActive?: boolean;
  rules?: unknown[];
}

interface ReferenceMessage {
  source: 'wastewise-reference';
  type: string;
  [key: string]: unknown;
}

const frameUrl = '/wastewise.html?v=mobile-auth-btn-2026-v2';

/**
 * Robustly converts a Base64 data URL to a binary Blob in-memory.
 * Avoids browser fetch(dataUrl) which can fail with "Failed to fetch" on large image payloads.
 */
function dataUrlToBlob(dataUrl: string): Blob {
  try {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0]?.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const b64 = parts[1] || '';
    const binary = atob(b64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch (err) {
    console.error('Failed to convert dataUrl to Blob:', err);
    throw new Error('The captured photo could not be prepared for analysis.');
  }
}

export default function WasteWisePage() {
  const cameraRef = useRef<CameraUploadHandle>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const busyRef = useRef(false);
  const [mounted, setMounted] = useState(false);
  const [isDesktop, setIsDesktop] = useState(false);
  const [wifiUrl, setWifiUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [showQrBadge, setShowQrBadge] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia('(min-width: 768px)');
    const syncViewport = () => setIsDesktop(mq.matches);
    syncViewport();
    mq.addEventListener?.('change', syncViewport);

    const fallbackUrl = `${window.location.origin}/`;
    setWifiUrl(fallbackUrl);
    fetch('/api/host-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.url && data.ip && data.ip !== 'localhost') {
          setWifiUrl(`${String(data.url).replace(/\/+$/, '')}/`);
        }
      })
      .catch(() => {
        // Keep origin fallback when host-info is unavailable
      });

    return () => mq.removeEventListener?.('change', syncViewport);
  }, []);

  const displayHost = wifiUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const handleCopy = () => {
    if (!wifiUrl) return;
    navigator.clipboard.writeText(wifiUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const sendToReference = useCallback((type: string, details: Record<string, unknown> = {}) => {
    frameRef.current?.contentWindow?.postMessage(
      { source: 'wastewise-app', type, ...details },
      window.location.origin
    );
  }, []);

  const setAnalyzing = useCallback((next: boolean) => {
    busyRef.current = next;
    setBusy(next);
    if (!next) sendToReference('analysis-finished');
  }, [sendToReference]);

  const handleAnalysisSuccess = useCallback((analysis: AnalysisResponse) => {
    setAnalyzing(false);
    sendToReference('analysis-result', { analysis });
  }, [sendToReference, setAnalyzing]);

  const handleAnalysisError = useCallback((error: Error) => {
    setAnalyzing(false);
    sendToReference('analysis-error', { error: error.message || 'Analysis failed. Please try again.' });
  }, [sendToReference, setAnalyzing]);

  const runTextAnalysis = useCallback(async (query: string, label?: string) => {
    if (busyRef.current) return;
    if (!query.trim()) {
      sendToReference('analysis-error', { error: 'Enter a waste item name.' });
      return;
    }
    setAnalyzing(true);
    sendToReference('analysis-start');
    if (cameraRef.current) {
      await cameraRef.current.analyzeText(query.trim(), label || query.trim());
    } else {
      try {
        const result = await apiClient.analyzeText(query.trim(), { localityId: 'metro-central' });
        handleAnalysisSuccess(result);
      } catch (err: unknown) {
        handleAnalysisError(err instanceof Error ? err : new Error(String(err)));
      }
    }
  }, [handleAnalysisError, handleAnalysisSuccess, sendToReference, setAnalyzing]);

  const runImageAnalysis = useCallback(async (dataUrl: string, filename: string) => {
    if (busyRef.current) return;
    try {
      const blob = dataUrlToBlob(dataUrl);
      const image = new File([blob], filename || 'wastewise-photo.jpg', {
        type: blob.type || 'image/jpeg'
      });
      setAnalyzing(true);
      sendToReference('analysis-start');
      const uploader = cameraRef.current;
      if (uploader) {
        await uploader.analyzeImageFile(image);
      } else {
        const result = await apiClient.analyzeImage(image, { localityId: 'metro-central' });
        handleAnalysisSuccess(result);
      }
    } catch (error) {
      handleAnalysisError(error instanceof Error ? error : new Error('Unable to analyze this photo.'));
    }
  }, [handleAnalysisError, handleAnalysisSuccess, sendToReference, setAnalyzing]);

  const runGuideAction = useCallback(async (message: ReferenceMessage) => {
    const action = message.action === 'activate' ? 'activate' : 'preview';
    const rawText = typeof message.rawText === 'string' ? message.rawText : '';
    if (!rawText.trim()) {
      sendToReference('guide-result', { action, error: 'Add guide text before previewing or activating it.' });
      return;
    }

    let adminToken = process.env.NODE_ENV === 'development' ? 'CHANGE_ME_ADMIN_PASSCODE' : '';
    if (!adminToken) {
      adminToken = window.prompt('Enter the server-configured WASTEWISE_ADMIN_TOKEN to manage this guide:') || '';
    }
    if (!adminToken) {
      sendToReference('guide-result', { action, error: 'Guide management requires the configured admin token.' });
      return;
    }

    try {
      const response = await fetch('/api/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': adminToken },
        body: JSON.stringify({
          action,
          rawText,
          localityName: message.localityName,
          guideName: message.guideName,
          issuingAuthority: message.issuingAuthority,
          version: message.version,
          effectiveDate: message.effectiveDate,
          isDemo: message.isDemo === true
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.reason || result.message || 'The guide could not be processed.');
      sendToReference('guide-result', {
        action,
        guide: result.guide,
        warnings: result.warnings || []
      });
    } catch (error) {
      sendToReference('guide-result', {
        action,
        error: error instanceof Error ? error.message : 'Unable to process the guide.'
      });
    }
  }, [sendToReference]);

  const handleReferenceMessage = useCallback(async (event: MessageEvent<ReferenceMessage>) => {
    if (
      event.origin !== window.location.origin ||
      event.source !== frameRef.current?.contentWindow ||
      event.data?.source !== 'wastewise-reference'
    ) return;

    const message = event.data;
    switch (message.type) {
      case 'reference-ready': {
        try {
          const response = await fetch('/api/guide');
          const data = await response.json();
          if (!response.ok) throw new Error(data.reason || 'Unable to load the active guide.');
          sendToReference('guide-state', { activeGuide: data.activeGuide });
        } catch (error) {
          sendToReference('analysis-error', {
            error: error instanceof Error ? error.message : 'Unable to load the active guide.'
          });
        }
        break;
      }
      case 'analyze-text':
        await runTextAnalysis(
          typeof message.query === 'string' ? message.query : '',
          typeof message.label === 'string' ? message.label : undefined
        );
        break;
      case 'analyze-image':
        if (typeof message.dataUrl === 'string') {
          await runImageAnalysis(message.dataUrl, typeof message.filename === 'string' ? message.filename : 'wastewise-photo.jpg');
        } else {
          handleAnalysisError(new Error('No photo data was received.'));
        }
        break;
      case 'guide-action':
        await runGuideAction(message);
        break;
      case 'clarify-analysis': {
        if (typeof message.analysisId !== 'string' || typeof message.question !== 'string' || typeof message.answer !== 'string') break;
        const isLocalNextAnalysis = message.analysisId === 'current' || message.analysisId.startsWith('analysis_');
        if (isLocalNextAnalysis) {
          sendToReference('clarify-local', { componentId: message.answer });
          break;
        }
        try {
          const result = await apiClient.clarifyAnalysis(message.analysisId, [
            { question: message.question, answer: message.answer }
          ]);
          handleAnalysisSuccess(result);
        } catch (error) {
          handleAnalysisError(error instanceof Error ? error : new Error('Unable to clarify this analysis.'));
        }
        break;
      }
      case 'correct-analysis': {
        if (typeof message.analysisId !== 'string' || !message.correction || typeof message.correction !== 'object') break;
        const correction = message.correction as {
          correctedItemName?: string;
          correctedMaterial?: string;
          correctedComponents?: Array<{ name: string; material: string }>;
        };
        const isLocalNextAnalysis = message.analysisId === 'current' || message.analysisId.startsWith('analysis_');
        try {
          if (isLocalNextAnalysis) {
            await fetch('/api/corrections', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                record: {
                  id: message.analysisId,
                  item: { name: correction.correctedItemName || 'Corrected item', material: correction.correctedMaterial || 'Unknown' }
                },
                correctionInput: {
                  correctedItemName: correction.correctedItemName,
                  correctedMaterial: correction.correctedMaterial
                }
              })
            }).catch(() => null);
          } else {
            await apiClient.submitCorrection(message.analysisId, correction);
          }
          sendToReference('correction-result', { correction });
        } catch (error) {
          sendToReference('correction-result', {
            error: error instanceof Error ? error.message : 'Unable to submit this correction.'
          });
        }
        break;
      }
    }
  }, [
    handleAnalysisError,
    handleAnalysisSuccess,
    runGuideAction,
    runImageAnalysis,
    runTextAnalysis,
    sendToReference
  ]);

  useEffect(() => {
    window.addEventListener('message', handleReferenceMessage);
    return () => window.removeEventListener('message', handleReferenceMessage);
  }, [handleReferenceMessage]);

  const handleFrameLoad = () => {
    frameRef.current?.contentWindow?.postMessage(
      { source: 'wastewise-app', type: 'app-ready' },
      window.location.origin
    );
  };

  return (
    <main style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#0b1220' }}>
      <iframe
        ref={frameRef}
        src={frameUrl}
        title="WasteWise"
        onLoad={handleFrameLoad}
        allow="camera *; microphone *; autoplay *; display-capture *"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
      />

      {/* Floating QR Code Badge — Desktop Only (>=768px) so it never covers mobile bottom nav */}
      {mounted && isDesktop && wifiUrl && showQrBadge && (
        <aside
          aria-label="Scan QR to open on mobile"
          style={{
            position: 'fixed',
            bottom: '16px',
            right: '16px',
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            background: 'linear-gradient(135deg, rgba(15, 20, 32, 0.96) 0%, rgba(20, 28, 45, 0.96) 100%)',
            border: '1px solid rgba(66, 133, 244, 0.45)',
            boxShadow: '0 10px 32px rgba(0, 0, 0, 0.7), 0 0 22px rgba(66, 133, 244, 0.2)',
            borderRadius: '20px',
            padding: '8px 12px 8px 8px',
            backdropFilter: 'blur(16px)',
            color: '#ffffff',
            fontFamily: 'system-ui, -apple-system, sans-serif'
          }}
        >
          <div
            style={{
              background: '#ffffff',
              padding: '4px',
              borderRadius: '12px',
              boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&margin=2&data=${encodeURIComponent(wifiUrl)}`}
              alt="Scan QR code with phone"
              width={60}
              height={60}
              style={{ borderRadius: '8px', display: 'block' }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: '132px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '9px', fontWeight: 800, textTransform: 'uppercase', color: '#4285F4', letterSpacing: '0.06em' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#34A853', display: 'inline-block' }} />
                Mobile Scanner
              </span>
              <button
                type="button"
                onClick={() => setShowQrBadge(false)}
                title="Minimize QR badge"
                style={{
                  background: 'rgba(255, 255, 255, 0.1)',
                  border: 0,
                  color: '#94A3B8',
                  borderRadius: '50%',
                  width: '18px',
                  height: '18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: '10px',
                  lineHeight: 1
                }}
              >
                ✕
              </button>
            </div>

            <span style={{ fontSize: '12px', fontWeight: 700, color: '#F3F4F8', lineHeight: 1.2 }}>
              📱 Scan with Phone
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '2px' }}>
              <span style={{ fontSize: '10px', fontFamily: 'monospace', color: '#93C5FD' }}>
                {displayHost}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                style={{
                  background: copied ? 'rgba(52, 168, 83, 0.25)' : 'rgba(66, 133, 244, 0.2)',
                  border: '1px solid rgba(66, 133, 244, 0.3)',
                  color: copied ? '#86EFAC' : '#93C5FD',
                  borderRadius: '6px',
                  padding: '2px 6px',
                  fontSize: '9px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                {copied ? '✓ Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </aside>
      )}
      {mounted && isDesktop && wifiUrl && !showQrBadge && (
        <button
          type="button"
          onClick={() => setShowQrBadge(true)}
          title="Show Phone QR Code"
          style={{
            position: 'fixed',
            bottom: '16px',
            right: '16px',
            zIndex: 99999,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 12px',
            borderRadius: '9999px',
            background: 'rgba(15, 20, 32, 0.92)',
            border: '1px solid rgba(66, 133, 244, 0.45)',
            color: '#93C5FD',
            fontSize: '11px',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
            backdropFilter: 'blur(12px)'
          }}
        >
          📱 Phone QR
        </button>
      )}

      {mounted && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-10000px',
            top: 0,
            width: 1,
            height: 1,
            overflow: 'hidden',
            visibility: 'hidden'
          }}
        >
          <CameraUpload
            ref={cameraRef}
            localityId="metro-central"
            onAnalysisStart={() => {
              busyRef.current = true;
              setBusy(true);
            }}
            onAnalysisSuccess={handleAnalysisSuccess}
            onError={handleAnalysisError}
            isLoading={busy}
          />
        </div>
      )}
    </main>
  );
}
