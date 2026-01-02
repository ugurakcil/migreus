<?php
/**
 * Database Migration Tool
 * Pure PHP + JS + CSS Implementation
 * Secure database comparison and migration between environments
 */

session_start();

// Security headers
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('X-XSS-Protection: 1; mode=block');

// CSRF Token generation
if (empty($_SESSION['csrf_token'])) {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
}

// Encryption functions for storing credentials securely in session
function encryptData($data, $key) {
    $iv = random_bytes(16);
    $encrypted = openssl_encrypt(json_encode($data), 'AES-256-CBC', $key, 0, $iv);
    return base64_encode($iv . $encrypted);
}

function decryptData($data, $key) {
    $data = base64_decode($data);
    $iv = substr($data, 0, 16);
    $encrypted = substr($data, 16);
    return json_decode(openssl_decrypt($encrypted, 'AES-256-CBC', $key, 0, $iv), true);
}

// Generate or retrieve encryption key
if (empty($_SESSION['enc_key'])) {
    $_SESSION['enc_key'] = bin2hex(random_bytes(32));
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Migreus - Database Migration Tool</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
    <link href="app.css" rel="stylesheet">
</head>
<body>
    <div class="app-container">
        <!-- Header -->
        <header class="header">
            <div class="logo">
                <div class="logo-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M4 6h16M4 12h16M4 18h16"/>
                        <circle cx="8" cy="6" r="2"/>
                        <circle cx="16" cy="12" r="2"/>
                        <circle cx="12" cy="18" r="2"/>
                    </svg>
                </div>
                <div class="logo-text">Migreus <span>v1.0</span></div>
            </div>
            <div class="header-actions">
                <div class="step-indicator">
                    <div class="step-dot active" data-step="1"></div>
                    <div class="step-dot" data-step="2"></div>
                    <div class="step-dot" data-step="3"></div>
                    <div class="step-dot" data-step="4"></div>
                </div>
            </div>
        </header>

        <!-- Screen 1: Login -->
        <div class="screen login-screen active" id="loginScreen">
            <div class="connection-card source">
                <div class="card-header">
                    <span class="card-badge">Source</span>
                    <span class="card-title">Development Database</span>
                    <span class="card-subtitle">Local / Dev</span>
                </div>
                <div class="card-body">
                    <div class="form-group">
                        <label class="form-label">Host</label>
                        <input type="text" class="form-input" id="sourceHost" value="localhost" placeholder="localhost">
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label class="form-label">Port</label>
                            <input type="text" class="form-input" id="sourcePort" value="3306" placeholder="3306">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Database</label>
                            <input type="text" class="form-input" id="sourceDb" placeholder="database_name">
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Username</label>
                        <input type="text" class="form-input" id="sourceUser" value="root" placeholder="root">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Password</label>
                        <input type="password" class="form-input" id="sourcePass" placeholder="••••••••">
                    </div>
                    <div class="connection-status" id="sourceStatus">
                        <div class="status-left">
                            <span class="status-dot"></span>
                            <span class="status-text">Waiting for connection...</span>
                        </div>
                        <button type="button" class="btn btn-ghost btn-test" data-type="source">Test</button>
                    </div>
                </div>
            </div>

            <div class="connection-card target">
                <div class="card-header">
                    <span class="card-badge">Target</span>
                    <span class="card-title">Production Database</span>
                    <span class="card-subtitle">Remote / Prod</span>
                </div>
                <div class="card-body">
                    <div class="form-group">
                        <label class="form-label">Host</label>
                        <input type="text" class="form-input" id="targetHost" placeholder="db.example.com">
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label class="form-label">Port</label>
                            <input type="text" class="form-input" id="targetPort" value="3306" placeholder="3306">
                        </div>
                        <div class="form-group">
                            <label class="form-label">Database</label>
                            <input type="text" class="form-input" id="targetDb" placeholder="database_name">
                        </div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Username</label>
                        <input type="text" class="form-input" id="targetUser" placeholder="db_user">
                    </div>
                    <div class="form-group">
                        <label class="form-label">Password</label>
                        <input type="password" class="form-input" id="targetPass" placeholder="••••••••">
                    </div>
                    <div class="connection-status" id="targetStatus">
                        <div class="status-left">
                            <span class="status-dot"></span>
                            <span class="status-text">Waiting for connection...</span>
                        </div>
                        <button type="button" class="btn btn-ghost btn-test" data-type="target">Test</button>
                    </div>
                </div>
            </div>
        </div>

        <div class="login-actions" id="loginActions">
            <button class="btn btn-primary connect-btn" id="connectBtn">
                <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M15 3h4a2 2 0 012 2v14a2 2 0 01-2 2h-4M10 17l5-5-5-5M13.8 12H3"/>
                </svg>
                Connect
            </button>
        </div>

        <!-- Screen 2: Backup -->
        <div class="screen backup-screen" id="backupScreen">
            <div class="backup-container">
                <h1 class="backup-title">Backing Up Databases</h1>
                <p class="backup-subtitle">Backups are being created for both databases before operations start</p>

                <div class="backup-cards">
                    <div class="backup-card source">
                        <div class="backup-card-header">
                            <span class="backup-card-title">Source Database</span>
                            <span class="backup-status-badge pending" id="sourceBackupStatus">Pending</span>
                        </div>
                        <div class="backup-progress">
                            <div class="progress-bar">
                                <div class="progress-fill" id="sourceProgress" style="width: 0%"></div>
                            </div>
                            <div class="backup-info">
                                <span id="sourceBackupSize">0 KB</span>
                                <span id="sourceBackupPercent">0%</span>
                            </div>
                        </div>
                        <div class="backup-details" id="sourceBackupDetails">
                            <p>Scanning tables...</p>
                        </div>
                    </div>

                    <div class="backup-card target">
                        <div class="backup-card-header">
                            <span class="backup-card-title">Target Database</span>
                            <span class="backup-status-badge pending" id="targetBackupStatus">Pending</span>
                        </div>
                        <div class="backup-progress">
                            <div class="progress-bar">
                                <div class="progress-fill" id="targetProgress" style="width: 0%"></div>
                            </div>
                            <div class="backup-info">
                                <span id="targetBackupSize">0 KB</span>
                                <span id="targetBackupPercent">0%</span>
                            </div>
                        </div>
                        <div class="backup-details" id="targetBackupDetails">
                            <p>Scanning tables...</p>
                        </div>
                    </div>
                </div>

                <div class="backup-overall">
                    <div class="backup-overall-title">Process Steps</div>
                    <div class="backup-steps">
                        <div class="backup-step active" id="step1">
                            <div class="backup-step-icon">
                                <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
                                </svg>
                            </div>
                            <span class="backup-step-label">Connection</span>
                        </div>
                        <div class="backup-step" id="step2">
                            <div class="backup-step-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                                </svg>
                            </div>
                            <span class="backup-step-label">Source Backup</span>
                        </div>
                        <div class="backup-step" id="step3">
                            <div class="backup-step-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
                                </svg>
                            </div>
                            <span class="backup-step-label">Target Backup</span>
                        </div>
                        <div class="backup-step" id="step4">
                            <div class="backup-step-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <circle cx="11" cy="11" r="8"/>
                                    <path d="M21 21l-4.35-4.35"/>
                                </svg>
                            </div>
                            <span class="backup-step-label">Analysis</span>
                        </div>
                        <div class="backup-step" id="step5">
                            <div class="backup-step-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <polyline points="20 6 9 17 4 12"/>
                                </svg>
                            </div>
                            <span class="backup-step-label">Ready</span>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Screen 3: Comparison -->
        <div class="screen comparison-screen" id="comparisonScreen">
            <div class="comparison-header">
                <div class="comparison-stats">
                    <div class="stat-item">
                        <span class="stat-dot danger"></span>
                        <span><strong id="missingCount">0</strong> Missing Tables</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-dot warning"></span>
                        <span><strong id="warningCount">0</strong> Differences</span>
                    </div>
                    <div class="stat-item">
                        <span class="stat-dot success"></span>
                        <span><strong id="matchCount">0</strong> Matching</span>
                    </div>
                </div>
                <div>
                    <button class="btn btn-secondary" id="refreshBtn">
                        <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M23 4v6h-6M1 20v-6h6"/>
                            <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
                        </svg>
                        Refresh
                    </button>
                </div>
            </div>
            <div class="comparison-body">
                <div class="comparison-pane source">
                    <div class="pane-header">
                        <div class="pane-title">
                            <span class="pane-badge source">Source</span>
                            <span id="sourceDbName">database_dev</span>
                        </div>
                        <span class="pane-info" id="sourceTableCount">0 tables</span>
                    </div>
                    <div class="pane-content" id="sourcePane">
                        <!-- Tables will be rendered here -->
                    </div>
                </div>

                <div class="action-column" id="actionColumn">
                    <!-- Sync buttons will be rendered here -->
                </div>

                <div class="comparison-pane target">
                    <div class="pane-header">
                        <div class="pane-title">
                            <span class="pane-badge target">Target</span>
                            <span id="targetDbName">database_prod</span>
                        </div>
                        <span class="pane-info" id="targetTableCount">0 tables</span>
                    </div>
                    <div class="pane-content" id="targetPane">
                        <!-- Tables will be rendered here -->
                    </div>
                </div>
            </div>
        </div>

        <!-- Screen 4: SQL Preview -->
        <div class="screen sql-screen" id="sqlScreen">
            <div class="sql-header">
                <h2 class="sql-title">SQL Changes Preview</h2>
                <p class="sql-subtitle">The SQL statements below will be executed on the related databases</p>
            </div>
            <div class="sql-body">
                <div class="sql-pane" id="sourceSqlPane">
                    <div class="sql-pane-header">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-source)" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 8v8M8 12h8"/>
                        </svg>
                        Source Database Changes
                    </div>
                    <div class="sql-textarea-wrapper">
                        <textarea class="sql-textarea" id="sourceSql" readonly></textarea>
                    </div>
                </div>
                <div class="sql-pane" id="targetSqlPane">
                    <div class="sql-pane-header">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent-target)" stroke-width="2">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 8v8M8 12h8"/>
                        </svg>
                        Target Database Changes
                    </div>
                    <div class="sql-textarea-wrapper">
                        <textarea class="sql-textarea" id="targetSql" readonly></textarea>
                    </div>
                </div>
            </div>
        </div>

        <!-- Bottom Bar -->
        <div class="bottom-bar" id="bottomBar">
            <div class="changes-count">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                    <line x1="16" y1="13" x2="8" y2="13"/>
                    <line x1="16" y1="17" x2="8" y2="17"/>
                </svg>
                <span><strong id="changesCount">0</strong> changes pending</span>
            </div>
            <div class="bottom-bar-actions">
                <button class="btn btn-danger" id="cancelChangesBtn">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"/>
                        <line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                    Clear All
                </button>
                <button class="btn btn-secondary" id="rebackupBtn">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
                        <polyline points="17 8 12 3 7 8"/>
                        <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                    Re-backup
                </button>
                <button class="btn btn-secondary" id="restoreBackupBtn">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="1 4 1 10 7 10"/>
                        <path d="M3.51 15a9 9 0 102.13-9.36L1 10"/>
                    </svg>
                    Restore Backups
                </button>
                <button class="btn btn-primary" id="previewChangesBtn">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                        <polyline points="14 2 14 8 20 8"/>
                        <line x1="16" y1="13" x2="8" y2="13"/>
                    </svg>
                    Proceed to SQL
                </button>
            </div>
        </div>

        <!-- SQL Screen Bottom Bar -->
        <div class="bottom-bar" id="sqlBottomBar">
            <div class="changes-count">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
                    <polyline points="14 2 14 8 20 8"/>
                </svg>
                <span>SQL statements ready</span>
            </div>
            <div class="bottom-bar-actions">
                <button class="btn btn-secondary" id="backToCompareBtn">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="19" y1="12" x2="5" y2="12"/>
                        <polyline points="12 19 5 12 12 5"/>
                    </svg>
                    Back
                </button>
                <button class="btn btn-success" id="executeChangesBtn">
                    <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polygon points="5 3 19 12 5 21 5 3"/>
                    </svg>
                    Execute Changes
                </button>
            </div>
        </div>
    </div>

    <!-- Toast Container -->
    <div class="toast-container" id="toastContainer"></div>

    <!-- Loading Overlay -->
    <div class="loading-overlay" id="loadingOverlay">
        <div class="loading-content">
            <div class="loading-spinner"></div>
            <div class="loading-text" id="loadingText">Processing...</div>
        </div>
    </div>

    <!-- Confirm Modal -->
    <div class="modal-overlay" id="confirmModal">
        <div class="modal">
            <div class="modal-header">
                <h3 class="modal-title" id="modalTitle">Confirm</h3>
                <button class="modal-close" id="modalClose">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <line x1="18" y1="6" x2="6" y2="18"/>
                        <line x1="6" y1="6" x2="18" y2="18"/>
                    </svg>
                </button>
            </div>
            <div class="modal-body" id="modalBody">
                <p>Do you want to proceed?</p>
            </div>
            <div class="modal-footer">
                <button class="btn btn-secondary" id="modalCancel">Cancel</button>
                <button class="btn btn-primary" id="modalConfirm">Confirm</button>
            </div>
        </div>
    </div>

    <input type="hidden" id="csrfToken" value="<?php echo $_SESSION['csrf_token']; ?>">

    <script src="app.js"></script>
</body>
</html>
