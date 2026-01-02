/**
 * Database Migration Tool - Frontend Application
 * Handles all UI interactions, state management, and API communication
 */

class DBMigrator {
    constructor() {
        this.currentScreen = 'login';
        this.csrfToken = document.getElementById('csrfToken').value;
        this.sourceData = null;
        this.targetData = null;
        this.differences = null;
        this.pendingChanges = {
            source: [],
            target: []
        };
        this.sourceSql = '';
        this.targetSql = '';
        
        this.init();
    }
    
    init() {
        this.bindEvents();
        this.updateStepIndicator(1);
    }
    
    bindEvents() {
        // Login screen
        document.getElementById('connectBtn').addEventListener('click', () => this.connect());
        document.querySelectorAll('.btn-test').forEach(btn => {
            btn.addEventListener('click', () => this.testConnection(btn.dataset.type));
        });
        
        // Comparison screen
        document.getElementById('refreshBtn').addEventListener('click', () => this.analyze());
        
        // Bottom bar actions
        document.getElementById('cancelChangesBtn').addEventListener('click', () => this.cancelAllChanges());
        document.getElementById('rebackupBtn').addEventListener('click', () => this.rebackup());
        document.getElementById('restoreBackupBtn').addEventListener('click', () => this.showRestoreModal());
        document.getElementById('previewChangesBtn').addEventListener('click', () => this.previewChanges());
        
        // SQL screen actions
        document.getElementById('backToCompareBtn').addEventListener('click', () => this.showScreen('comparison'));
        document.getElementById('executeChangesBtn').addEventListener('click', () => this.executeChanges());
        
        // Modal
        document.getElementById('modalClose').addEventListener('click', () => this.hideModal());
        document.getElementById('modalCancel').addEventListener('click', () => this.hideModal());
        
        // Input validation feedback
        document.querySelectorAll('.form-input').forEach(input => {
            input.addEventListener('input', () => this.validateInput(input));
        });

        window.addEventListener('resize', () => this.syncComparisonHeights());
    }
    
    // API Methods
    async api(action, data = {}) {
        try {
            const response = await fetch('api.php', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action,
                    csrf_token: this.csrfToken,
                    ...data
                })
            });
            
            const result = await response.json();
            
            if (!result.success) {
                throw new Error(result.error || 'Operation failed');
            }
            
            return result;
        } catch (error) {
            this.showToast(error.message, 'error');
            throw error;
        }
    }
    
    // Connection
    async connect() {
        const source = {
            host: document.getElementById('sourceHost').value.trim(),
            port: document.getElementById('sourcePort').value.trim(),
            database: document.getElementById('sourceDb').value.trim(),
            username: document.getElementById('sourceUser').value.trim(),
            password: document.getElementById('sourcePass').value
        };
        
        const target = {
            host: document.getElementById('targetHost').value.trim(),
            port: document.getElementById('targetPort').value.trim(),
            database: document.getElementById('targetDb').value.trim(),
            username: document.getElementById('targetUser').value.trim(),
            password: document.getElementById('targetPass').value
        };
        
        // Validate
        if (!source.database || !target.database) {
            this.showToast('Database names cannot be empty', 'error');
            return;
        }
        
        this.showLoading('Testing connections...');
        
        try {
            const result = await this.api('connect', { source, target });
            
            this.updateConnectionStatus('source', true);
            this.updateConnectionStatus('target', true);
            
            document.getElementById('sourceDbName').textContent = result.source.database;
            document.getElementById('targetDbName').textContent = result.target.database;
            
            this.hideLoading();
            this.showToast('Connections successful!', 'success');
            
            // Start backup process
            this.showScreen('backup');
            this.startBackupProcess();
            
        } catch (error) {
            this.hideLoading();
            this.updateConnectionStatus('source', false, error.message);
            this.updateConnectionStatus('target', false, error.message);
        }
    }
    
    updateConnectionStatus(type, success, message = null) {
        const statusEl = document.getElementById(`${type}Status`);
        const dot = statusEl.querySelector('.status-dot');
        const text = statusEl.querySelector('.status-text');
        
        dot.classList.remove('connected', 'error');
        statusEl.classList.remove('success', 'error');
        
        if (success) {
            dot.classList.add('connected');
            statusEl.classList.add('success');
            text.textContent = 'Connection successful';
        } else if (message) {
            dot.classList.add('error');
            statusEl.classList.add('error');
            text.textContent = message;
        }
    }

    async testConnection(type) {
        const isSource = type === 'source';
        const payload = {
            host: document.getElementById(isSource ? 'sourceHost' : 'targetHost').value.trim(),
            port: document.getElementById(isSource ? 'sourcePort' : 'targetPort').value.trim(),
            database: document.getElementById(isSource ? 'sourceDb' : 'targetDb').value.trim(),
            username: document.getElementById(isSource ? 'sourceUser' : 'targetUser').value.trim(),
            password: document.getElementById(isSource ? 'sourcePass' : 'targetPass').value
        };

        if (!payload.database) {
            this.showToast('Database name cannot be empty', 'error');
            return;
        }

        const statusEl = document.getElementById(`${type}Status`);
        const dot = statusEl.querySelector('.status-dot');
        const text = statusEl.querySelector('.status-text');
        statusEl.classList.remove('success', 'error');
        dot.classList.remove('connected', 'error');
        text.textContent = 'Testing connection...';

        try {
            await this.api('test', { type, config: payload });
            this.updateConnectionStatus(type, true);
        } catch (error) {
            this.updateConnectionStatus(type, false, error.message);
        }
    }
    
    // Backup Process
    async startBackupProcess() {
        this.updateStepIndicator(2);
        
        // Step 1: Connection check (already done)
        this.completeBackupStep(1);
        this.activateBackupStep(2);
        
        // Step 2: Source backup
        await this.performBackup('source');
        this.completeBackupStep(2);
        this.activateBackupStep(3);
        
        // Step 3: Target backup
        await this.performBackup('target');
        this.completeBackupStep(3);
        this.activateBackupStep(4);
        
        // Step 4: Analysis
        await this.analyze();
        this.completeBackupStep(4);
        this.activateBackupStep(5);
        
        // Step 5: Ready
        this.completeBackupStep(5);
        
        await this.delay(500);
        this.showToast('Backups completed, analysis finished!', 'success');
        
        await this.delay(1000);
        this.showScreen('comparison');
        this.updateStepIndicator(3);
    }
    
    async performBackup(type) {
        const statusBadge = document.getElementById(`${type}BackupStatus`);
        const progressBar = document.getElementById(`${type}Progress`);
        const sizeEl = document.getElementById(`${type}BackupSize`);
        const percentEl = document.getElementById(`${type}BackupPercent`);
        const detailsEl = document.getElementById(`${type}BackupDetails`);
        
        statusBadge.className = 'backup-status-badge running';
        statusBadge.textContent = 'Backing up';
        
        // Simulate progress animation
        let progress = 0;
        const progressInterval = setInterval(() => {
            progress += Math.random() * 15;
            if (progress > 90) progress = 90;
            progressBar.style.width = `${progress}%`;
            percentEl.textContent = `${Math.round(progress)}%`;
        }, 200);
        
        detailsEl.innerHTML = '<p>Backing up tables...</p>';
        
        try {
            const result = await this.api('backup', { type });
            
            clearInterval(progressInterval);
            progressBar.style.width = '100%';
            percentEl.textContent = '100%';
            
            sizeEl.textContent = this.formatBytes(result.size);
            detailsEl.innerHTML = `<p>${result.tables} backed up</p><p>File: ${result.file}</p>`;
            
            statusBadge.className = 'backup-status-badge completed';
            statusBadge.textContent = 'Completed';
            
        } catch (error) {
            clearInterval(progressInterval);
            statusBadge.className = 'backup-status-badge error';
            statusBadge.textContent = 'Error';
            detailsEl.innerHTML = `<p style="color: var(--danger);">${error.message}</p>`;
            throw error;
        }
    }
    
    activateBackupStep(step) {
        const el = document.getElementById(`step${step}`);
        el.classList.add('active');
        el.querySelector('.backup-step-icon').innerHTML = `
            <svg class="spinner" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
            </svg>
        `;
    }
    
    completeBackupStep(step) {
        const el = document.getElementById(`step${step}`);
        el.classList.remove('active');
        el.classList.add('completed');
        el.querySelector('.backup-step-icon').innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="20 6 9 17 4 12"/>
            </svg>
        `;
    }
    
    // Analysis
    async analyze() {
        this.showLoading('Analyzing databases...');
        
        try {
            const result = await this.api('analyze');
            this.sourceData = result.data.source;
            this.targetData = result.data.target;
            this.differences = result.data.differences;
            
            this.renderComparison();
            this.hideLoading();
            
        } catch (error) {
            this.hideLoading();
        }
    }
    
    renderComparison() {
        const sourcePane = document.getElementById('sourcePane');
        const targetPane = document.getElementById('targetPane');
        const actionColumn = document.getElementById('actionColumn');
        
        sourcePane.innerHTML = '';
        targetPane.innerHTML = '';
        actionColumn.innerHTML = '';
        
        let missingCount = 0;
        let warningCount = 0;
        let matchCount = 0;
        
        // Get all tables sorted
        const allTables = Object.keys(this.differences).sort();
        
        allTables.forEach(tableName => {
            const diff = this.differences[tableName];
            const sourceTable = this.sourceData.tables[tableName];
            const targetTable = this.targetData.tables[tableName];
            
            let sourceHtml = '';
            let targetHtml = '';
            let actionHtml = '';
            
            const hasIssues = diff.status === 'warning' || diff.status === 'missing_source' || diff.status === 'missing_target';
            const shouldBeOpen = hasIssues;
            
            if (diff.status === 'missing_source') {
                missingCount++;
                sourceHtml = this.createMissingPlaceholder(tableName, 'source');
                targetHtml = this.createTableItem(tableName, targetTable, 'target', [], shouldBeOpen, 'missing');
                actionHtml = this.createSyncButton(tableName, 'to_source', 'create_table');
            } else if (diff.status === 'missing_target') {
                missingCount++;
                sourceHtml = this.createTableItem(tableName, sourceTable, 'source', [], shouldBeOpen, 'missing');
                targetHtml = this.createMissingPlaceholder(tableName, 'target');
                actionHtml = this.createSyncButton(tableName, 'to_target', 'create_table');
            } else {
                if (diff.status === 'warning') {
                    warningCount++;
                }
                
                if (diff.status === 'ok') {
                    matchCount++;
                }
                
                const sourceIssues = diff.issues.filter(i => 
                    i.type === 'missing_column_target' ||
                    i.type === 'missing_index_target' ||
                    i.type.includes('mismatch')
                );
                const targetIssues = diff.issues.filter(i => 
                    i.type === 'missing_column_source' ||
                    i.type === 'missing_index_source' ||
                    i.type.includes('mismatch')
                );
                
                sourceHtml = this.createTableItem(tableName, sourceTable, 'source', sourceIssues, shouldBeOpen);
                targetHtml = this.createTableItem(tableName, targetTable, 'target', targetIssues, shouldBeOpen);
                
                if (diff.issues.length > 0) {
                    actionHtml = this.createSyncButtonGroup(tableName, diff.issues);
                }
            }
            
            sourcePane.insertAdjacentHTML('beforeend', sourceHtml);
            targetPane.insertAdjacentHTML('beforeend', targetHtml);
            actionColumn.insertAdjacentHTML('beforeend', `<div class="action-group" data-table="${tableName}">${actionHtml}</div>`);
        });
        
        // Update stats
        document.getElementById('missingCount').textContent = missingCount;
        document.getElementById('warningCount').textContent = warningCount;
        document.getElementById('matchCount').textContent = matchCount;
        document.getElementById('sourceTableCount').textContent = `${Object.keys(this.sourceData.tables).length} tablo`;
        document.getElementById('targetTableCount').textContent = `${Object.keys(this.targetData.tables).length} tablo`;
        
        // Bind toggle events
        this.bindTableToggles();

        this.applyPendingState();
        requestAnimationFrame(() => {
            if (document.getElementById('comparisonScreen').classList.contains('active')) {
                this.syncComparisonHeights();
            }
        });
        
        // Show/hide bottom bar
        this.updateBottomBar();
    }
    
    createTableItem(tableName, tableData, side, issues, isOpen = false, status = null) {
        const hasWarning = issues.length > 0;
        const statusClass = status === 'missing' ? 'missing' : (hasWarning ? 'has-warning' : '');
        const openClass = isOpen ? 'open' : '';
        
        let statusBadge = '';
        if (status === 'missing') {
            statusBadge = '<span class="table-status missing">Missing on other side</span>';
        } else if (hasWarning) {
            statusBadge = `<span class="table-status warning">${issues.length} Differences</span>`;
        } else {
            statusBadge = '<span class="table-status ok">Matching</span>';
        }
        
        // Build columns HTML
        let columnsHtml = '<div class="column-list">';
        
        if (tableData && tableData.columns) {
            Object.values(tableData.columns).forEach(col => {
                const colIssue = issues.find(i => i.column === col.name);
                let colClass = '';
                let issueNote = '';
                
                if (colIssue) {
                    if (colIssue.type.includes('missing')) {
                        colClass = 'missing';
                        issueNote = `<span style="color: var(--danger); margin-left: auto; font-size: 11px;">Missing on other side</span>`;
                    } else if (colIssue.type.includes('mismatch')) {
                        colClass = 'type-mismatch';
                        if (colIssue.type === 'type_mismatch') {
                            const otherType = side === 'source' ? colIssue.target_type : colIssue.source_type;
                            issueNote = `<span style="color: var(--warning); margin-left: auto; font-size: 11px;">Other side: ${otherType}</span>`;
                        } else if (colIssue.type === 'nullable_mismatch') {
                            const otherNullable = side === 'source' ? colIssue.target : colIssue.source;
                            issueNote = `<span style="color: var(--warning); margin-left: auto; font-size: 11px;">Other side: ${otherNullable ? 'NULL' : 'NOT NULL'}</span>`;
                        } else if (colIssue.type === 'default_mismatch') {
                            const otherDefault = side === 'source' ? colIssue.target : colIssue.source;
                            const otherText = otherDefault === null ? 'NULL' : (otherDefault === '' ? '\"\"' : otherDefault);
                            issueNote = `<span style="color: var(--warning); margin-left: auto; font-size: 11px;">Other side: ${otherText}</span>`;
                        }
                    }
                }
                
                let attrs = '';
                if (col.key === 'PRI') attrs += '<span class="column-attr pk">PK</span>';
                if (!col.nullable) attrs += '<span class="column-attr nn">NN</span>';
                if (col.extra.includes('auto_increment')) attrs += '<span class="column-attr ai">AI</span>';
                if (col.key === 'MUL' || col.key === 'UNI') attrs += '<span class="column-attr idx">IDX</span>';
                
                columnsHtml += `
                    <div class="column-item ${colClass}" data-column="${col.name}" data-order="${col.position}">
                        <span class="column-name">${col.name}</span>
                        <span class="column-type">${col.type}</span>
                        <div class="column-attrs">${attrs}</div>
                        ${issueNote}
                    </div>
                `;
            });
        }
        columnsHtml += '</div>';
        
        // Build indexes HTML
        let indexesHtml = '';
        if (tableData && tableData.indexes && Object.keys(tableData.indexes).length > 0) {
            indexesHtml = '<div class="index-section"><div class="index-title">Indexes</div>';
            
            Object.values(tableData.indexes).forEach(idx => {
                const idxIssue = issues.find(i => i.index === idx.name);
                let idxClass = '';
                if (idxIssue) {
                    idxClass = idxIssue.type.includes('missing') ? 'missing' : 'mismatch';
                }
                const idxType = idx.name === 'PRIMARY' ? 'PRIMARY' : (idx.unique ? 'UNIQUE' : 'INDEX');
                
                indexesHtml += `
                    <div class="index-item ${idxClass}" data-index="${idx.name}">
                        <span class="index-name">${idx.name}</span>
                        <span class="index-columns">(${idx.columns.join(', ')})</span>
                        <span class="index-type">${idxType}</span>
                    </div>
                `;
            });
            indexesHtml += '</div>';
        }
        
        return `
            <div class="table-item ${statusClass} ${openClass}" data-table="${tableName}" data-side="${side}">
                <div class="table-header">
                    <div class="table-toggle">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="9 18 15 12 9 6"/>
                        </svg>
                    </div>
                    <span class="table-name">${tableName}</span>
                    <div class="table-meta">
                        <span class="table-count">${tableData?.row_count ?? 0} rows</span>
                        ${statusBadge}
                    </div>
                </div>
                <div class="table-body">
                    ${columnsHtml}
                    ${indexesHtml}
                </div>
            </div>
        `;
    }
    
    createMissingPlaceholder(tableName, side) {
        return `
            <div class="missing-placeholder" data-table="${tableName}" data-side="${side}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="15" y1="9" x2="9" y2="15"/>
                    <line x1="9" y1="9" x2="15" y2="15"/>
                </svg>
                <span><strong>${tableName}</strong> table is missing here</span>
            </div>
        `;
    }

    createGhostTableNode(tableName, tableData, side) {
        if (!tableData) return null;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = this.createTableItem(tableName, tableData, side, [], true, null);
        const node = wrapper.firstElementChild;
        if (!node) return null;
        node.classList.add('ghost-table');
        node.dataset.ghost = 'true';
        const badge = node.querySelector('.table-status');
        if (badge) {
            badge.textContent = 'Will be copied';
            badge.className = 'table-status ghost';
        }
        return node;
    }
    
    createSyncButton(tableName, direction, changeType) {
        const icon = this.getSyncIcon(direction, false);
        
        return `
            <button class="sync-btn ${direction === 'to_target' ? 'to-target' : 'to-source'}" 
                    data-table="${tableName}" 
                    data-direction="${direction}"
                    data-type="${changeType}"
                    title="${direction === 'to_target' ? 'Copy to Target' : 'Copy to Source'}">
                ${icon}
            </button>
        `;
    }
    
    createSyncButtonGroup(tableName, issues) {
        // Create buttons for each type of issue
        let buttons = '';
        
        const hasSourceMissing = issues.some(i => 
            i.type === 'missing_column_source' || i.type === 'missing_index_source'
        );
        const hasTargetMissing = issues.some(i => 
            i.type === 'missing_column_target' || i.type === 'missing_index_target'
        );
        const hasMismatch = issues.some(i => i.type.includes('mismatch'));
        
        if (hasTargetMissing || hasMismatch) {
            buttons += this.createSyncButton(tableName, 'to_target', 'sync');
        }
        if (hasSourceMissing || hasMismatch) {
            buttons += this.createSyncButton(tableName, 'to_source', 'sync');
        }
        
        return buttons;
    }
    
    bindTableToggles() {
        document.querySelectorAll('.table-header').forEach(header => {
            header.addEventListener('click', (e) => {
                const tableItem = e.currentTarget.closest('.table-item');
                const tableName = tableItem.dataset.table;
                
                // Toggle both sides
                document.querySelectorAll(`.table-item[data-table="${tableName}"]`).forEach(item => {
                    item.classList.toggle('open');
                });

                requestAnimationFrame(() => this.syncComparisonHeights());
            });
        });
        
        // Bind sync buttons
        document.querySelectorAll('.sync-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleChange(btn);
            });
        });
    }

    toggleChange(btn) {
        const table = btn.dataset.table;
        const direction = btn.dataset.direction;
        const type = btn.dataset.type;
        
        if (btn.classList.contains('selected')) {
            this.removeChanges(table, direction);
            btn.classList.remove('selected');
            btn.classList.remove('revert');
            btn.innerHTML = this.getSyncIcon(direction, false);
            this.updateBottomBar();
            this.applyPendingState();
            requestAnimationFrame(() => this.syncComparisonHeights());
        this.showToast('Change removed', 'info');
            return;
        }
        
        this.addChange(table, direction, type);
        btn.classList.add('selected');
        btn.classList.add('revert');
        btn.innerHTML = this.getSyncIcon(direction, true);
        this.updateBottomBar();
        this.applyPendingState();
        requestAnimationFrame(() => this.syncComparisonHeights());
        this.showToast('Change added', 'info');
    }

    getSyncIcon(direction, isRevert) {
        if (isRevert) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 14 4 9 9 4"/><path d="M4 9h10a6 6 0 1 1 0 12h-2"/></svg>';
        }
        return direction === 'to_target'
            ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>'
            : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>';
    }
    
    addChange(table, direction, type) {
        const targetDb = direction === 'to_target' ? 'target' : 'source';
        const diff = this.differences[table];
        
        if (type === 'create_table') {
            this.pendingChanges[targetDb].push({
                table,
                type: 'create_table',
                direction
            });
        } else if (type === 'sync') {
            // Add all relevant changes
            if (diff.issues) {
                diff.issues.forEach(issue => {
                    if (direction === 'to_target' && (issue.type.includes('target') || issue.type.includes('mismatch'))) {
                        this.addIssueChange(table, issue, 'target', direction);
                    } else if (direction === 'to_source' && (issue.type.includes('source') || issue.type.includes('mismatch'))) {
                        this.addIssueChange(table, issue, 'source', direction);
                    }
                });
            }
        }
    }

    removeChanges(table, direction) {
        const targetDb = direction === 'to_target' ? 'target' : 'source';
        this.pendingChanges[targetDb] = this.pendingChanges[targetDb].filter(change => {
            return !(change.table === table && change.direction === direction);
        });
    }
    
    addIssueChange(table, issue, targetDb, direction) {
        if (issue.type === 'missing_column_target') {
            this.pendingChanges.target.push({
                table,
                type: 'add_column',
                column: issue.column,
                definition: issue.source_def,
                position: issue.source_def?.position ?? null,
                direction
            });
        } else if (issue.type === 'missing_column_source') {
            this.pendingChanges.source.push({
                table,
                type: 'add_column',
                column: issue.column,
                definition: issue.target_def,
                position: issue.target_def?.position ?? null,
                direction
            });
        } else if (issue.type === 'type_mismatch' || issue.type === 'nullable_mismatch' || issue.type === 'default_mismatch') {
            const sourceCol = this.sourceData.tables[table]?.columns[issue.column];
            const targetCol = this.targetData.tables[table]?.columns[issue.column];
            
            if (targetDb === 'target' && sourceCol) {
                this.pendingChanges.target.push({
                    table,
                    type: 'modify_column',
                    column: issue.column,
                    definition: sourceCol,
                    direction
                });
            } else if (targetDb === 'source' && targetCol) {
                this.pendingChanges.source.push({
                    table,
                    type: 'modify_column',
                    column: issue.column,
                    definition: targetCol,
                    direction
                });
            }
        } else if (issue.type === 'missing_index_target') {
            this.pendingChanges.target.push({
                table,
                type: 'add_index',
                index: issue.source_def,
                direction
            });
        } else if (issue.type === 'missing_index_source') {
            this.pendingChanges.source.push({
                table,
                type: 'add_index',
                index: issue.target_def,
                direction
            });
        } else if (issue.type === 'index_mismatch') {
            if (targetDb === 'target') {
                this.pendingChanges.target.push({
                    table,
                    type: 'drop_index',
                    index_name: issue.index,
                    direction
                });
                this.pendingChanges.target.push({
                    table,
                    type: 'add_index',
                    index: issue.source,
                    direction
                });
            } else {
                this.pendingChanges.source.push({
                    table,
                    type: 'drop_index',
                    index_name: issue.index,
                    direction
                });
                this.pendingChanges.source.push({
                    table,
                    type: 'add_index',
                    index: issue.target,
                    direction
                });
            }
        }
    }
    
    updateBottomBar() {
        const totalChanges = this.pendingChanges.source.length + this.pendingChanges.target.length;
        const bottomBar = document.getElementById('bottomBar');
        
        if (totalChanges > 0) {
            bottomBar.classList.add('visible');
            document.getElementById('changesCount').textContent = totalChanges;
        } else {
            bottomBar.classList.remove('visible');
        }
    }
    
    cancelAllChanges() {
        this.pendingChanges = { source: [], target: [] };
        this.updateBottomBar();
        this.renderComparison();
        this.showToast('All changes cleared', 'info');
    }
    
    async rebackup() {
        this.showModal(
            'Refresh Backups',
            'New backups will be created for both databases. Continue?',
            async () => {
                this.hideModal();
                this.showLoading('Taking backups...');
                
                try {
                    await this.api('backup', { type: 'source' });
                    await this.api('backup', { type: 'target' });
                    
                    this.hideLoading();
                    this.showToast('Backups updated', 'success');
                } catch (error) {
                    this.hideLoading();
                }
            }
        );
    }
    
    showRestoreModal() {
        document.getElementById('modalTitle').textContent = 'Restore Backup';
        document.getElementById('modalBody').innerHTML = `
            <p style="margin-bottom: 20px;">Which database do you want to restore?</p>
            <div style="display: flex; gap: 12px;">
                <button class="btn btn-secondary" id="restoreSource" style="flex: 1;">
                    Source Database
                </button>
                <button class="btn btn-secondary" id="restoreTarget" style="flex: 1;">
                    Target Database
                </button>
            </div>
            <p style="margin-top: 16px; font-size: 12px; color: var(--text-muted);">
                ⚠️ This action cannot be undone. Current data will be replaced with the backup.
            </p>
        `;
        document.getElementById('modalConfirm').style.display = 'none';
        document.getElementById('confirmModal').classList.add('active');
        
        document.getElementById('restoreSource').addEventListener('click', () => this.restoreBackup('source'));
        document.getElementById('restoreTarget').addEventListener('click', () => this.restoreBackup('target'));
    }
    
    async restoreBackup(type) {
        this.hideModal();
        this.showLoading(`${type} database is being restored...`);
        
        try {
            const result = await this.api('restore', { type });
            this.hideLoading();
            this.showToast(result.message, 'success');
            
            // Re-analyze
            await this.analyze();
        } catch (error) {
            this.hideLoading();
        }
    }
    
    async previewChanges() {
        this.showLoading('Generating SQL statements...');
        
        try {
            // Generate SQL for all pending changes
            this.sourceSql = await this.generateSqlForChanges('source');
            this.targetSql = await this.generateSqlForChanges('target');
            
            document.getElementById('sourceSql').value = this.sourceSql || '-- No changes for Source';
            document.getElementById('targetSql').value = this.targetSql || '-- No changes for Target';
            
            // Adjust pane visibility
            const sourceSqlPane = document.getElementById('sourceSqlPane');
            const targetSqlPane = document.getElementById('targetSqlPane');
            
            if (!this.sourceSql && this.targetSql) {
                sourceSqlPane.classList.add('hidden');
                targetSqlPane.classList.add('full-width');
            } else if (this.sourceSql && !this.targetSql) {
                targetSqlPane.classList.add('hidden');
                sourceSqlPane.classList.add('full-width');
            } else {
                sourceSqlPane.classList.remove('hidden', 'full-width');
                targetSqlPane.classList.remove('hidden', 'full-width');
            }
            
            this.hideLoading();
            this.showScreen('sql');
            this.updateStepIndicator(4);
            
        } catch (error) {
            this.hideLoading();
        }
    }
    
    async generateSqlForChanges(targetDb) {
        const changes = this.pendingChanges[targetDb];
        if (changes.length === 0) return '';
        
        const sqlParts = [];
        
        for (const change of changes) {
            try {
                const result = await this.api('generate_sql', { change });
                if (result.sql) {
                    sqlParts.push(`-- ${change.table}: ${change.type}`);
                    sqlParts.push(result.sql + ';');
                    sqlParts.push('');
                }
            } catch (error) {
                sqlParts.push(`-- ERROR: SQL could not be generated for ${change.table}`);
            }
        }
        
        return sqlParts.join('\n');
    }
    
    async executeChanges() {
        this.showModal(
            'Execute Changes',
            'SQL statements will be executed on the related databases. This action cannot be undone. Continue?',
            async () => {
                this.hideModal();
                this.showLoading('Applying changes...');
                
                try {
                    // Execute source changes
                    if (this.sourceSql) {
                        await this.api('execute', { target_db: 'source', sql: this.sourceSql });
                    }
                    
                    // Execute target changes
                    if (this.targetSql) {
                        await this.api('execute', { target_db: 'target', sql: this.targetSql });
                    }
                    
                    this.hideLoading();
                    this.showToast('Changes applied successfully!', 'success');
                    
                    // Clear pending changes
                    this.pendingChanges = { source: [], target: [] };
                    this.sourceSql = '';
                    this.targetSql = '';
                    
                    // Re-analyze
                    await this.analyze();
                    this.showScreen('comparison');
                    
                } catch (error) {
                    this.hideLoading();
                }
            }
        );
    }
    
    // Screen Management
    showScreen(screenName) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(`${screenName}Screen`).classList.add('active');
        
        // Manage bottom bars
        document.getElementById('bottomBar').classList.remove('visible');
        document.getElementById('sqlBottomBar').classList.remove('visible');
        document.getElementById('loginActions').style.display = 'none';
        
        if (screenName === 'login') {
            document.getElementById('loginActions').style.display = 'flex';
        } else if (screenName === 'comparison') {
            this.updateBottomBar();
            requestAnimationFrame(() => this.syncComparisonHeights());
        } else if (screenName === 'sql') {
            document.getElementById('sqlBottomBar').classList.add('visible');
        }
        
        this.currentScreen = screenName;
    }

    applyPendingState() {
        document.querySelectorAll('.sync-btn').forEach(btn => btn.classList.remove('selected'));
        document.querySelectorAll('.table-item, .missing-placeholder, .column-item, .index-item').forEach(el => {
            el.classList.remove('pending-target', 'pending-source', 'pending-add-target', 'pending-add-source');
        });
        document.querySelectorAll('.missing-placeholder').forEach(el => {
            el.classList.remove('pending-ghost');
            el.classList.remove('hidden');
        });
        document.querySelectorAll('.ghost-column, .ghost-index, .ghost-table').forEach(el => el.remove());
        
        const selectedKeys = new Set();
        
        const markChanges = (changes, destSide) => {
            const tableClass = destSide === 'target' ? 'pending-target' : 'pending-source';
            const addClass = destSide === 'target' ? 'pending-add-target' : 'pending-add-source';
            
            changes.forEach(change => {
                selectedKeys.add(`${change.table}|${change.direction}`);
                
                const tableEl = document.querySelector(`.table-item[data-table="${change.table}"][data-side="${destSide}"]`);
                if (tableEl) {
                    tableEl.classList.add(tableClass);
                }
                
                const placeholderEl = document.querySelector(`.missing-placeholder[data-table="${change.table}"][data-side="${destSide}"]`);
                if (placeholderEl) {
                    placeholderEl.classList.add(tableClass);
                    if (change.type === 'create_table') {
                        placeholderEl.classList.add('pending-ghost');
                        placeholderEl.classList.add('hidden');
                        const otherSide = destSide === 'target' ? 'source' : 'target';
                        const tableData = otherSide === 'source'
                            ? this.sourceData.tables[change.table]
                            : this.targetData.tables[change.table];
                        const ghostNode = this.createGhostTableNode(change.table, tableData, destSide);
                        if (ghostNode) {
                            ghostNode.classList.add(tableClass);
                            placeholderEl.insertAdjacentElement('afterend', ghostNode);
                        }
                    }
                }
                
                if (change.type === 'add_column' || change.type === 'modify_column' || change.type === 'drop_column') {
                    const colEl = document.querySelector(`.table-item[data-table="${change.table}"][data-side="${destSide}"] .column-item[data-column="${change.column}"]`);
                    if (colEl) {
                        colEl.classList.add(tableClass);
                    } else {
                        const otherSide = destSide === 'target' ? 'source' : 'target';
                        const otherColEl = document.querySelector(`.table-item[data-table="${change.table}"][data-side="${otherSide}"] .column-item[data-column="${change.column}"]`);
                        const destList = document.querySelector(`.table-item[data-table="${change.table}"][data-side="${destSide}"] .column-list`);
                        const ghostExists = destList && destList.querySelector(`.ghost-column[data-column="${change.column}"]`);
                        if (destList && !ghostExists) {
                            let order = change.position;
                            if (!Number.isFinite(order)) {
                                order = otherColEl ? parseInt(otherColEl.dataset.order, 10) : Number.MAX_SAFE_INTEGER;
                            }
                            const ghost = document.createElement('div');
                            const colType = change.definition?.type || '';
                            ghost.className = `column-item ghost-column ${addClass}`;
                            ghost.dataset.column = change.column;
                            ghost.dataset.order = Number.isFinite(order) ? order : 9999;
                            ghost.innerHTML = `
                                <span class="column-name">${change.column}</span>
                                <span class="column-type">${colType}</span>
                                <div class="column-attrs"></div>
                                <span class="ghost-note">To be added</span>
                            `;
                            
                            let inserted = false;
                            const items = Array.from(destList.querySelectorAll('.column-item'));
                            for (const item of items) {
                                const itemOrder = parseInt(item.dataset.order, 10);
                                if (!Number.isNaN(itemOrder) && itemOrder >= order) {
                                    destList.insertBefore(ghost, item);
                                    inserted = true;
                                    break;
                                }
                            }
                            if (!inserted) {
                                destList.appendChild(ghost);
                            }
                        } else if (otherColEl) {
                            otherColEl.classList.add(addClass);
                        }
                    }
                }
                
                if (change.type === 'add_index' || change.type === 'drop_index') {
                    const idxName = change.index?.name || change.index_name;
                    if (idxName) {
                        const idxEl = document.querySelector(`.table-item[data-table="${change.table}"][data-side="${destSide}"] .index-item[data-index="${idxName}"]`);
                        if (idxEl) {
                            idxEl.classList.add(tableClass);
                        } else if (change.type === 'add_index') {
                            const destTable = document.querySelector(`.table-item[data-table="${change.table}"][data-side="${destSide}"]`);
                            if (destTable) {
                                let indexSection = destTable.querySelector('.index-section');
                                if (!indexSection) {
                                    const tableBody = destTable.querySelector('.table-body');
                                    indexSection = document.createElement('div');
                                    indexSection.className = 'index-section';
                                    indexSection.innerHTML = '<div class="index-title">Indexes</div>';
                                    tableBody.appendChild(indexSection);
                                }
                                
                                const ghostIndex = document.createElement('div');
                                ghostIndex.className = `index-item ghost-index ${addClass}`;
                                ghostIndex.dataset.index = idxName;
                                const cols = change.index?.columns ? `(${change.index.columns.join(', ')})` : '';
                                const idxType = change.index?.name === 'PRIMARY' ? 'PRIMARY' : (change.index?.unique ? 'UNIQUE' : 'INDEX');
                                ghostIndex.innerHTML = `
                                    <span class="index-name">${idxName}</span>
                                    <span class="index-columns">${cols}</span>
                                    <span class="index-type">${idxType}</span>
                                    <span class="ghost-note">To be added</span>
                                `;
                                
                                indexSection.appendChild(ghostIndex);
                            }
                        }
                    }
                }
            });
        };
        
        markChanges(this.pendingChanges.target, 'target');
        markChanges(this.pendingChanges.source, 'source');
        
        document.querySelectorAll('.sync-btn').forEach(btn => {
            if (selectedKeys.has(`${btn.dataset.table}|${btn.dataset.direction}`)) {
                btn.classList.add('selected');
            }
        });
    }

    syncComparisonHeights() {
        if (!this.differences) return;
        
        const tables = Object.keys(this.differences);
        tables.forEach(table => {
            const sourceEl = document.querySelector(`.table-item[data-table="${table}"][data-side="source"]:not(.ghost-table)`)
                || document.querySelector(`.table-item[data-table="${table}"][data-side="source"].ghost-table`)
                || document.querySelector(`.missing-placeholder[data-table="${table}"][data-side="source"]`);
            const targetEl = document.querySelector(`.table-item[data-table="${table}"][data-side="target"]:not(.ghost-table)`)
                || document.querySelector(`.table-item[data-table="${table}"][data-side="target"].ghost-table`)
                || document.querySelector(`.missing-placeholder[data-table="${table}"][data-side="target"]`);
            const actionEl = document.querySelector(`.action-group[data-table="${table}"]`);
            
            if (sourceEl) {
                sourceEl.style.minHeight = '';
            }
            if (targetEl) {
                targetEl.style.minHeight = '';
            }
            if (actionEl) {
                actionEl.style.height = '';
            }
            
            const sourceHeight = sourceEl ? sourceEl.offsetHeight : 0;
            const targetHeight = targetEl ? targetEl.offsetHeight : 0;
            const maxHeight = Math.max(sourceHeight, targetHeight);
            
            if (sourceEl) {
                sourceEl.style.minHeight = maxHeight ? `${maxHeight}px` : '';
            }
            if (targetEl) {
                targetEl.style.minHeight = maxHeight ? `${maxHeight}px` : '';
            }
            if (actionEl) {
                actionEl.style.height = maxHeight ? `${maxHeight}px` : '';
            }
        });
    }
    
    updateStepIndicator(step) {
        document.querySelectorAll('.step-dot').forEach((dot, index) => {
            dot.classList.remove('active', 'completed');
            if (index + 1 < step) {
                dot.classList.add('completed');
            } else if (index + 1 === step) {
                dot.classList.add('active');
            }
        });
    }
    
    // UI Helpers
    showLoading(text = 'Processing...') {
        document.getElementById('loadingText').textContent = text;
        document.getElementById('loadingOverlay').classList.add('active');
    }
    
    hideLoading() {
        document.getElementById('loadingOverlay').classList.remove('active');
    }
    
    showToast(message, type = 'info') {
        const container = document.getElementById('toastContainer');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        
        const icons = {
            success: '<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
            error: '<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
            warning: '<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
            info: '<svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>'
        };
        
        toast.innerHTML = `
            ${icons[type]}
            <span>${message}</span>
            <button class="toast-close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/>
                    <line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
            </button>
        `;
        
        toast.querySelector('.toast-close').addEventListener('click', () => {
            toast.remove();
        });
        
        container.appendChild(toast);
        
        setTimeout(() => {
            toast.remove();
        }, 5000);
    }
    
    showModal(title, body, onConfirm) {
        document.getElementById('modalTitle').textContent = title;
        document.getElementById('modalBody').innerHTML = `<p>${body}</p>`;
        document.getElementById('modalConfirm').style.display = 'inline-flex';
        document.getElementById('confirmModal').classList.add('active');
        
        const confirmBtn = document.getElementById('modalConfirm');
        const newConfirmBtn = confirmBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
        newConfirmBtn.addEventListener('click', onConfirm);
    }
    
    hideModal() {
        document.getElementById('confirmModal').classList.remove('active');
    }
    
    validateInput(input) {
        const isValid = input.value.trim() !== '';
        input.style.borderColor = isValid ? '' : 'var(--danger)';
    }
    
    formatBytes(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
    
    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

// Initialize application
document.addEventListener('DOMContentLoaded', () => {
    window.app = new DBMigrator();
});
