import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

const Webhooks = () => {
    const [config, setConfig] = useState({ webhook_url: '', webhook_secret: '' });
    const [logs, setLogs] = useState([]);

    // Hardcoded for test environment as auth is not fully persistent in frontend code
    const API_KEY = 'key_test_abc123';
    const API_SECRET = 'secret_test_xyz789';

    useEffect(() => {
        const init = async () => {
            try {
                const mRes = await fetch('http://localhost:8000/api/v1/test/merchant');
                if (!mRes.ok) return;
                const mData = await mRes.json();

                setConfig({
                    webhook_url: mData.webhook_url || '',
                    webhook_secret: mData.webhook_secret || 'whsec_test_abc123'
                });

                const logsRes = await fetch('http://localhost:8000/api/v1/webhooks', {
                    headers: {
                        'X-Api-Key': API_KEY,
                        'X-Api-Secret': API_SECRET
                    }
                });
                if (logsRes.ok) {
                    const logsData = await logsRes.json();
                    setLogs(logsData.data || []);
                }
            } catch (e) { console.error(e); }
        };
        init();
    }, []);

    const handleSave = async (e) => {
        e.preventDefault();
        try {
            const res = await fetch('http://localhost:8000/api/v1/test/merchant', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ webhook_url: config.webhook_url })
            });
            if (res.ok) {
                alert('Configuration saved');
            }
        } catch (error) {
            console.error(error);
        }
    };

    const handleRetry = async (id) => {
        try {
            const res = await fetch(`http://localhost:8000/api/v1/webhooks/${id}/retry`, {
                method: 'POST',
                headers: {
                    'X-Api-Key': API_KEY,
                    'X-Api-Secret': API_SECRET
                }
            });
            if (res.ok) {
                setLogs(logs.map(l => l.id === id ? { ...l, status: 'pending', attempts: 1 } : l));
            }
        } catch (e) { console.error(e); }
    };

    return (
        <div className="container" data-test-id="webhook-config">
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
                <h1>Webhook Configuration</h1>
                <nav>
                    <Link to="/dashboard" style={{ color: 'white', marginRight: '1rem' }}>Dashboard</Link>
                    <Link to="/dashboard/docs" style={{ color: 'white' }}>Docs</Link>
                </nav>
            </header>

            <form data-test-id="webhook-config-form" onSubmit={handleSave} className="card" style={{ marginBottom: '2rem' }}>
                <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem' }}>Webhook URL</label>
                    <input
                        data-test-id="webhook-url-input"
                        type="url"
                        placeholder="https://yoursite.com/webhook"
                        value={config.webhook_url}
                        onChange={e => setConfig({ ...config, webhook_url: e.target.value })}
                        style={{ width: '100%', padding: '0.5rem' }}
                    />
                </div>

                <div style={{ marginBottom: '1rem' }}>
                    <label style={{ display: 'block', marginBottom: '0.5rem' }}>Webhook Secret</label>
                    <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                        <span data-test-id="webhook-secret" style={{ fontFamily: 'monospace', padding: '0.5rem', background: '#333', borderRadius: '4px' }}>
                            {config.webhook_secret}
                        </span>
                        <button data-test-id="regenerate-secret-button" type="button">Regenerate</button>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '1rem' }}>
                    <button data-test-id="save-webhook-button" type="submit">Save Configuration</button>
                    <button data-test-id="test-webhook-button" type="button">Send Test Webhook</button>
                </div>
            </form>

            <h3>Webhook Logs</h3>
            <div className="card" style={{ overflowX: 'auto' }}>
                <table data-test-id="webhook-logs-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                        <tr style={{ textAlign: 'left' }}>
                            <th>Event</th>
                            <th>Status</th>
                            <th>Attempts</th>
                            <th>Last Attempt</th>
                            <th>Response</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody>
                        {logs.map(log => (
                            <tr key={log.id} data-test-id="webhook-log-item" data-webhook-id={log.id} style={{ borderTop: '1px solid #333' }}>
                                <td data-test-id="webhook-event" style={{ padding: '0.5rem' }}>{log.event}</td>
                                <td data-test-id="webhook-status" style={{ padding: '0.5rem' }}>{log.status}</td>
                                <td data-test-id="webhook-attempts" style={{ padding: '0.5rem' }}>{log.attempts}</td>
                                <td data-test-id="webhook-last-attempt" style={{ padding: '0.5rem' }}>{log.last_attempt_at ? new Date(log.last_attempt_at).toLocaleString() : '-'}</td>
                                <td data-test-id="webhook-response-code" style={{ padding: '0.5rem' }}>{log.response_code || '-'}</td>
                                <td style={{ padding: '0.5rem' }}>
                                    <button
                                        data-test-id="retry-webhook-button"
                                        data-webhook-id={log.id}
                                        onClick={() => handleRetry(log.id)}
                                    >
                                        Retry
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default Webhooks;
