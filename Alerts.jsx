import React, { useEffect, useState, useRef, useCallback } from 'react';
import { fetchLatestAnalytics } from '../api';
import {
  AlertTriangle,
  CheckCircle2,
  Activity,
  Droplets,
  Bell,
  BellOff,
  X,
  Clock,
  History
} from 'lucide-react';

export default function Alerts() {
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [acknowledgedAlerts, setAcknowledgedAlerts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('hydroiq_acked') || '[]');
    } catch {
      return [];
    }
  });
  const [alertHistory, setAlertHistory] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('hydroiq_history') || '[]');
    } catch {
      return [];
    }
  });
  const [showHistory, setShowHistory] = useState(false);
  const [notifPermission, setNotifPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'denied'
  );
  const [toasts, setToasts] = useState([]);
  const notifiedRef = useRef(new Set());

  // ============================================================
  // BROWSER NOTIFICATION PERMISSION
  // ============================================================
  const requestNotifPermission = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setNotifPermission(result);
  };

  // ============================================================
  // SHOW IN-APP TOAST
  // ============================================================
  const showToast = useCallback((title, message, type) => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, title, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  // ============================================================
  // FIRE BROWSER PUSH NOTIFICATION
  // ============================================================
  const fireNotification = useCallback((title, message) => {
    if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      new Notification(title, {
        body: message,
        icon: '/favicon.ico'
      });
    }
  }, []);

  // ============================================================
  // LOAD DATA + TRIGGER NOTIFICATIONS
  // ============================================================
  const loadDashboardData = useCallback(async () => {
    try {
      const analyticsData = await fetchLatestAnalytics();
      setAnalysis(analyticsData);

      const zones = Array.isArray(analyticsData?.zones)
        ? analyticsData.zones
        : [];

      zones.forEach((zone) => {
        const condition = String(
          zone?.stage || zone?.condition?.condition || 'NORMAL'
        ).toUpperCase();

        const risk = Number(zone?.risk?.score ?? zone?.risk?.wrs ?? 0);
        const leakDetected = zone?.leak?.leak_detected === true;
        const zoneName = zone?.zone || 'Unknown';
        const priority = zone?.priority?.priority || '';
        const alertKey = `${zoneName}-${condition}`;

        const isAlert =
          leakDetected || condition !== 'NORMAL' || risk >= 35;

        const isHighPriority =
          condition === 'LEAK' ||
          condition === 'CRITICAL' ||
          priority === 'P1' ||
          priority === 'P2' ||
          risk >= 60;

        if (isAlert && isHighPriority && !notifiedRef.current.has(alertKey)) {
          notifiedRef.current.add(alertKey);

          const title = getAlertTitleStatic(condition, zoneName);
          const message =
            zone?.priority?.recommended_action ||
            getAlertMessageStatic(condition);

          // Browser push notification
          fireNotification(`🚨 HydroIQ — ${title}`, message);

          // In-app toast
          showToast(title, message, getAlertTypeStatic(condition, priority, risk));

          // Save to history
          const historyEntry = {
            id: alertKey + '-' + Date.now(),
            zone: zoneName,
            condition,
            priority,
            risk,
            title,
            message,
            time: new Date().toLocaleTimeString(),
            date: new Date().toLocaleDateString()
          };

          setAlertHistory((prev) => {
            const updated = [historyEntry, ...prev].slice(0, 50);
            localStorage.setItem('hydroiq_history', JSON.stringify(updated));
            return updated;
          });
        }

        // Clear from notified when zone returns to NORMAL
        if (!isAlert && notifiedRef.current.has(alertKey)) {
          notifiedRef.current.delete(alertKey);
        }
      });
    } catch (error) {
      console.error('Alerts dashboard error:', error);
    } finally {
      setLoading(false);
    }
  }, [fireNotification, showToast]);

  useEffect(() => {
    loadDashboardData();
    const interval = setInterval(loadDashboardData, 3000);
    return () => clearInterval(interval);
  }, [loadDashboardData]);

  // ============================================================
  // SAVE ACKNOWLEDGED ALERTS TO LOCALSTORAGE
  // ============================================================
  useEffect(() => {
    localStorage.setItem('hydroiq_acked', JSON.stringify(acknowledgedAlerts));
  }, [acknowledgedAlerts]);

  // ============================================================
  // STATIC HELPERS (used before render + inside callbacks)
  // ============================================================
  function getAlertTypeStatic(condition, priority, risk) {
    if (
      condition === 'LEAK' ||
      condition === 'CRITICAL' ||
      priority === 'P1' ||
      risk >= 70
    ) return 'CRITICAL';
    if (condition === 'SENSOR_FAULT' || priority === 'P2' || risk >= 60)
      return 'HIGH';
    return 'MEDIUM';
  }

  function getAlertTitleStatic(condition, zoneName) {
    if (condition === 'LEAK') return `Pipeline Leak Detected — ${zoneName}`;
    if (condition === 'EARLY_ANOMALY') return `Early Network Anomaly — ${zoneName}`;
    if (condition === 'WATER_QUALITY') return `Water Quality Warning — ${zoneName}`;
    if (condition === 'SENSOR_FAULT') return `Sensor Fault — ${zoneName}`;
    if (condition === 'CRITICAL') return `Critical Network Condition — ${zoneName}`;
    return `Network Alert — ${zoneName}`;
  }

  function getAlertMessageStatic(condition) {
    if (condition === 'LEAK')
      return 'Multiple sensor signals indicate a possible pipeline leak. Immediate inspection and isolation is recommended.';
    if (condition === 'EARLY_ANOMALY')
      return 'An abnormal network condition has been detected and should be monitored.';
    if (condition === 'WATER_QUALITY')
      return 'Water quality parameters require attention.';
    if (condition === 'SENSOR_FAULT')
      return 'One or more sensors require inspection or recalibration.';
    if (condition === 'CRITICAL')
      return 'A critical network condition requires immediate attention.';
    return 'Investigate the affected zone.';
  }

  // ============================================================
  // RENDER HELPERS
  // ============================================================
  const zones = Array.isArray(analysis?.zones) ? analysis.zones : [];

  const activeAlerts = zones.filter((zone) => {
    const condition = String(
      zone?.stage || zone?.condition?.condition || 'NORMAL'
    ).toUpperCase();
    const risk = Number(zone?.risk?.score ?? zone?.risk?.wrs ?? 0);
    const leakDetected = zone?.leak?.leak_detected === true;
    return leakDetected || condition !== 'NORMAL' || risk >= 35;
  }).filter((zone) => {
    const key = `${zone?.zone}-${String(zone?.stage || zone?.condition?.condition || 'NORMAL').toUpperCase()}`;
    return !acknowledgedAlerts.includes(key);
  });

  const highestRisk = zones.reduce((highest, zone) => {
    const risk = Number(zone?.risk?.score ?? zone?.risk?.wrs ?? 0);
    return Math.max(highest, Number.isFinite(risk) ? risk : 0);
  }, 0);

  const getCondition = (zone) =>
    String(zone?.stage || zone?.condition?.condition || 'NORMAL').toUpperCase();

  const getPriority = (zone) => zone?.priority?.priority || null;

  const getAlertType = (zone) => {
    const condition = getCondition(zone);
    const priority = String(getPriority(zone) || '').toUpperCase();
    const risk = Number(zone?.risk?.score ?? zone?.risk?.wrs ?? 0);
    return getAlertTypeStatic(condition, priority, risk);
  };

  const getAlertTitle = (zone) =>
    getAlertTitleStatic(getCondition(zone), zone?.zone || 'Unknown Zone');

  const getAlertMessage = (zone) =>
    zone?.priority?.recommended_action ||
    getAlertMessageStatic(getCondition(zone));

  const getIcon = (zone) => {
    const condition = getCondition(zone);
    if (condition === 'WATER_QUALITY') return Droplets;
    if (condition === 'EARLY_ANOMALY' || condition === 'SENSOR_FAULT')
      return Activity;
    return AlertTriangle;
  };

  const typeClass = (type) => {
    if (type === 'CRITICAL') return 'text-red-400 bg-red-500/10 border-red-500/30';
    if (type === 'HIGH') return 'text-orange-400 bg-orange-500/10 border-orange-500/30';
    return 'text-warningOrange bg-yellow-500/10 border-yellow-500/30';
  };

  const acknowledgeAlert = (zone) => {
    const key = `${zone?.zone}-${getCondition(zone)}`;
    setAcknowledgedAlerts((prev) => [...prev, key]);
  };

  const clearAllAcknowledged = () => setAcknowledgedAlerts([]);

  const clearHistory = () => {
    setAlertHistory([]);
    localStorage.removeItem('hydroiq_history');
  };

  // ============================================================
  // LOADING STATE
  // ============================================================
  if (loading) {
    return (
      <div className="p-6">
        <p className="text-gray-400">Loading alerts...</p>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="p-6">
        <div className="bg-cardBg p-5 rounded-xl border border-gray-800">
          <p className="text-warningOrange">Unable to retrieve network data.</p>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER
  // ============================================================
  return (
    <div className="p-6 space-y-6">

      {/* ==================================================
          IN-APP TOAST NOTIFICATIONS
      =================================================== */}
      <div className="fixed top-4 right-4 z-50 space-y-3 w-80">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`p-4 rounded-xl border shadow-lg backdrop-blur-sm animate-pulse-once ${typeClass(toast.type)}`}
          >
            <div className="flex justify-between items-start gap-2">
              <div>
                <p className="font-bold text-sm">{toast.title}</p>
                <p className="text-xs mt-1 opacity-80">{toast.message}</p>
              </div>
              <button
                onClick={() =>
                  setToasts((prev) => prev.filter((t) => t.id !== toast.id))
                }
                className="opacity-60 hover:opacity-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* ==================================================
          HEADER
      =================================================== */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Alerts & Notifications</h2>
          <p className="text-sm text-gray-400 mt-1">
            Real-time network events requiring attention
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* NOTIFICATION PERMISSION BUTTON */}
          <button
            onClick={requestNotifPermission}
            title={
              notifPermission === 'granted'
                ? 'Browser notifications enabled'
                : 'Enable browser notifications'
            }
            className={`p-2 rounded-lg border text-xs flex items-center gap-2 ${
              notifPermission === 'granted'
                ? 'border-accentTeal/30 text-accentTeal bg-accentTeal/10'
                : 'border-gray-700 text-gray-400 hover:border-gray-500'
            }`}
          >
            {notifPermission === 'granted' ? (
              <><Bell className="w-4 h-4" /> Notifications On</>
            ) : (
              <><BellOff className="w-4 h-4" /> Enable Notifications</>
            )}
          </button>

          {/* HISTORY TOGGLE */}
          <button
            onClick={() => setShowHistory((prev) => !prev)}
            className="p-2 rounded-lg border border-gray-700 text-gray-400 hover:border-gray-500 flex items-center gap-2 text-xs"
          >
            <History className="w-4 h-4" />
            History ({alertHistory.length})
          </button>

          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-accentTeal/10 text-accentTeal border border-accentTeal/30">
            ● LIVE
          </span>
        </div>
      </div>

      {/* ==================================================
          SUMMARY CARDS
      =================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">

        <div className="bg-cardBg p-5 rounded-xl border border-gray-800">
          <p className="text-sm text-gray-400">Active Alerts</p>
          <p className={`text-3xl font-bold mt-2 ${activeAlerts.length > 0 ? 'text-red-400' : 'text-accentTeal'}`}>
            {activeAlerts.length}
          </p>
        </div>

        <div className="bg-cardBg p-5 rounded-xl border border-gray-800">
          <p className="text-sm text-gray-400">Acknowledged</p>
          <p className="text-3xl font-bold mt-2 text-gray-400">
            {acknowledgedAlerts.length}
          </p>
        </div>

        <div className="bg-cardBg p-5 rounded-xl border border-gray-800">
          <p className="text-sm text-gray-400">Highest Network Risk</p>
          <p className="text-3xl font-bold mt-2 text-warningOrange">
            {highestRisk}
            <span className="text-sm text-gray-500">/100</span>
          </p>
        </div>

        <div className="bg-cardBg p-5 rounded-xl border border-gray-800">
          <p className="text-sm text-gray-400">Monitored Zones</p>
          <p className="text-3xl font-bold mt-2">{zones.length}</p>
        </div>

      </div>

      {/* ==================================================
          ALERT HISTORY PANEL
      =================================================== */}
      {showHistory && (
        <div className="bg-cardBg p-5 rounded-xl border border-gray-800">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <History className="w-5 h-5 text-gray-400" />
              Alert History
            </h3>
            <button
              onClick={clearHistory}
              className="text-xs text-gray-500 hover:text-red-400 border border-gray-700 px-3 py-1 rounded-lg"
            >
              Clear History
            </button>
          </div>

          {alertHistory.length === 0 ? (
            <p className="text-gray-500 text-sm">No alert history yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {alertHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-3 p-3 rounded-lg bg-gray-900/40 border border-gray-800"
                >
                  <Clock className="w-4 h-4 text-gray-500 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{entry.title}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{entry.message}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-gray-500">{entry.time}</p>
                    <p className="text-xs text-gray-600">{entry.date}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================
          ACTIVE ALERTS
      =================================================== */}
      <div className="bg-cardBg p-5 rounded-xl border border-gray-800">

        <div className="flex justify-between items-center mb-5">
          <h3 className="text-lg font-semibold">Active Alerts</h3>
          <div className="flex items-center gap-3">
            {acknowledgedAlerts.length > 0 && (
              <button
                onClick={clearAllAcknowledged}
                className="text-xs text-gray-500 hover:text-accentTeal border border-gray-700 px-3 py-1 rounded-lg"
              >
                Show Acknowledged ({acknowledgedAlerts.length})
              </button>
            )}
            <span className="text-xs text-gray-500">
              Powered by HydroIQ Analytics
            </span>
          </div>
        </div>

        {/* NO ALERTS */}
        {activeAlerts.length === 0 ? (
          <div className="flex items-center gap-3 p-5 rounded-lg bg-accentTeal/5 border border-accentTeal/20">
            <CheckCircle2 className="w-6 h-6 text-accentTeal" />
            <div>
              <p className="font-semibold text-accentTeal">No Active Alerts</p>
              <p className="text-sm text-gray-400 mt-1">
                HydroIQ is not detecting any immediate network issues.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {activeAlerts.map((zone, index) => {
              const type = getAlertType(zone);
              const Icon = getIcon(zone);
              const zoneName = zone?.zone || 'Unknown';
              const device = zone?.device_id || 'Unknown';
              const risk = Number(zone?.risk?.score ?? zone?.risk?.wrs ?? 0);
              const priority = getPriority(zone);
              const condition = getCondition(zone);

              return (
                <div
                  key={`${zoneName}-${condition}-${index}`}
                  className="p-4 rounded-xl border border-gray-800 bg-gray-900/40"
                >
                  <div className="flex items-start gap-4">

                    {/* ICON */}
                    <div className={`p-3 rounded-lg border ${typeClass(type)}`}>
                      <Icon className="w-6 h-6" />
                    </div>

                    {/* CONTENT */}
                    <div className="flex-1">
                      <div className="flex justify-between items-start gap-4">
                        <div>
                          <h4 className="font-semibold text-lg">
                            {getAlertTitle(zone)}
                          </h4>
                          <p className="text-sm text-gray-400 mt-1">
                            {getAlertMessage(zone)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`px-2 py-1 rounded text-xs font-bold border ${typeClass(type)}`}>
                            {type}
                          </span>

                          {/* ACKNOWLEDGE BUTTON */}
                          <button
                            onClick={() => acknowledgeAlert(zone)}
                            title="Acknowledge alert"
                            className="p-1.5 rounded-lg border border-gray-700 text-gray-400 hover:border-accentTeal hover:text-accentTeal transition-colors"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* META */}
                      <div className="flex flex-wrap gap-6 mt-4 text-xs text-gray-500">
                        <span>
                          Device:{' '}
                          <strong className="text-gray-300">{device}</strong>
                        </span>
                        <span>
                          Zone:{' '}
                          <strong className="text-gray-300">{zoneName}</strong>
                        </span>
                        <span>
                          WRS:{' '}
                          <strong className="text-gray-300">{risk}/100</strong>
                        </span>
                        <span>
                          Condition:{' '}
                          <strong className="text-gray-300">{condition}</strong>
                        </span>
                        {priority && (
                          <span>
                            Priority:{' '}
                            <strong className="text-red-400">
                              {String(priority).toUpperCase()}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>

                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
