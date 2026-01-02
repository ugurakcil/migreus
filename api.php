<?php
/**
 * Database Migration Tool - API Handler
 * Handles all AJAX requests for database operations
 */

session_start();
header('Content-Type: application/json');

// Security headers
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

// Error reporting
error_reporting(E_ALL);
ini_set('display_errors', 0);

// Helper functions
function jsonResponse($data, $status = 200) {
    http_response_code($status);
    echo json_encode($data);
    exit;
}

function jsonError($message, $status = 400) {
    jsonResponse(['success' => false, 'error' => $message], $status);
}

function validateCsrf($token) {
    if (empty($_SESSION['csrf_token']) || $token !== $_SESSION['csrf_token']) {
        jsonError('Invalid CSRF token', 403);
    }
}

// Encryption functions
function encryptData($data, $key) {
    $iv = random_bytes(16);
    $encrypted = openssl_encrypt(json_encode($data), 'AES-256-CBC', $key, 0, $iv);
    return base64_encode($iv . $encrypted);
}

function decryptData($data, $key) {
    $data = base64_decode($data);
    $iv = substr($data, 0, 16);
    $encrypted = substr($data, 16);
    $decrypted = openssl_decrypt($encrypted, 'AES-256-CBC', $key, 0, $iv);
    return $decrypted ? json_decode($decrypted, true) : null;
}

function normalizeColumnType($type) {
    $normalized = strtolower(trim($type));
    $normalized = preg_replace('/\s+/', ' ', $normalized);
    $normalized = preg_replace('/\s*\(\s*/', '(', $normalized);
    $normalized = preg_replace('/\s*\)\s*/', ')', $normalized);
    $normalized = preg_replace('/\s*,\s*/', ',', $normalized);
    
    if (preg_match('/^(tinyint|smallint|mediumint|int|integer|bigint)\((\d+)\)( unsigned)?$/', $normalized, $matches)) {
        $unsigned = isset($matches[3]) ? $matches[3] : '';
        $normalized = $matches[1] . ($unsigned ? ' unsigned' : '');
    }
    
    return $normalized;
}

function normalizeDefaultValue($value) {
    if ($value === null) {
        return null;
    }
    
    $normalized = trim((string)$value);
    $upper = strtoupper($normalized);
    
    if ($upper === 'NULL') {
        return null;
    }
    
    if ($upper === 'CURRENT_TIMESTAMP' || $upper === 'CURRENT_TIMESTAMP()') {
        return 'CURRENT_TIMESTAMP';
    }
    
    return $normalized;
}

function normalizeIndexDef($indexDef) {
    return [
        'unique' => $indexDef['unique'] ?? false,
        'columns' => $indexDef['columns'] ?? []
    ];
}

// Get connection from session
function getConnection($type) {
    if (empty($_SESSION['enc_key']) || empty($_SESSION['connections'][$type])) {
        return null;
    }
    return decryptData($_SESSION['connections'][$type], $_SESSION['enc_key']);
}

// Create PDO connection
function createPDO($config) {
    try {
        $dsn = "mysql:host={$config['host']};port={$config['port']};dbname={$config['database']};charset=utf8mb4";
        $options = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4"
        ];
        return new PDO($dsn, $config['username'], $config['password'], $options);
    } catch (PDOException $e) {
        return null;
    }
}

// Get request data
$input = json_decode(file_get_contents('php://input'), true);
$action = $input['action'] ?? $_GET['action'] ?? '';

// Validate CSRF for all POST requests
if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action !== 'connect') {
    validateCsrf($input['csrf_token'] ?? '');
}

switch ($action) {
    case 'connect':
        // Test and store connections
        $source = $input['source'] ?? [];
        $target = $input['target'] ?? [];
        $csrf = $input['csrf_token'] ?? '';
        
        validateCsrf($csrf);
        
        // Validate input
        $requiredFields = ['host', 'port', 'database', 'username'];
        foreach ($requiredFields as $field) {
            if (empty($source[$field]) || empty($target[$field])) {
                jsonError("All fields are required: $field");
            }
        }
        
        // Test source connection
        $sourcePdo = createPDO($source);
        if (!$sourcePdo) {
            jsonError('Could not connect to source database');
        }
        
        // Test target connection
        $targetPdo = createPDO($target);
        if (!$targetPdo) {
            jsonError('Could not connect to target database');
        }
        
        // Generate encryption key if not exists
        if (empty($_SESSION['enc_key'])) {
            $_SESSION['enc_key'] = bin2hex(random_bytes(32));
        }
        
        // Store encrypted credentials
        $_SESSION['connections'] = [
            'source' => encryptData($source, $_SESSION['enc_key']),
            'target' => encryptData($target, $_SESSION['enc_key'])
        ];
        
        jsonResponse([
            'success' => true,
            'source' => ['database' => $source['database']],
            'target' => ['database' => $target['database']]
        ]);
        break;

    case 'test':
        $type = $input['type'] ?? '';
        $config = $input['config'] ?? [];
        $csrf = $input['csrf_token'] ?? '';

        validateCsrf($csrf);

        if (!in_array($type, ['source', 'target'], true)) {
            jsonError('Invalid test type');
        }

        $requiredFields = ['host', 'port', 'database', 'username'];
        foreach ($requiredFields as $field) {
            if (empty($config[$field])) {
            jsonError("All fields are required: $field");
            }
        }

        $pdo = createPDO($config);
        if (!$pdo) {
            jsonError(ucfirst($type) . ' database connection failed');
        }

        jsonResponse(['success' => true]);
        break;

    case 'backup':
        // Create database backup
        $type = $input['type'] ?? '';
        if (!in_array($type, ['source', 'target'])) {
            jsonError('Invalid backup type');
        }
        
        $config = getConnection($type);
        if (!$config) {
            jsonError('Connection not found');
        }
        
        $pdo = createPDO($config);
        if (!$pdo) {
            jsonError('Database connection failed');
        }
        
        try {
            $backupDir = sys_get_temp_dir() . '/db_migrator_backups';
            if (!is_dir($backupDir)) {
                mkdir($backupDir, 0700, true);
            }
            
            $timestamp = date('Y-m-d_H-i-s');
            $backupFile = "$backupDir/{$type}_{$config['database']}_{$timestamp}.sql";
            
            // Get all tables
            $tables = $pdo->query("SHOW TABLES")->fetchAll(PDO::FETCH_COLUMN);
            $totalTables = count($tables);
            
            $backup = "-- Database Backup: {$config['database']}\n";
            $backup .= "-- Generated: " . date('Y-m-d H:i:s') . "\n";
            $backup .= "-- Type: $type\n\n";
            $backup .= "SET FOREIGN_KEY_CHECKS=0;\n\n";
            
            $tablesDone = 0;
            $totalSize = 0;
            
            foreach ($tables as $table) {
                // Get CREATE TABLE statement
                $stmt = $pdo->query("SHOW CREATE TABLE `$table`");
                $row = $stmt->fetch();
                $backup .= "DROP TABLE IF EXISTS `$table`;\n";
                $backup .= $row['Create Table'] . ";\n\n";
                
                // Get table data
                $rows = $pdo->query("SELECT * FROM `$table`")->fetchAll();
                if (!empty($rows)) {
                    $columns = array_keys($rows[0]);
                    $columnList = '`' . implode('`, `', $columns) . '`';
                    
                    foreach ($rows as $row) {
                        $values = array_map(function($val) use ($pdo) {
                            if ($val === null) return 'NULL';
                            return $pdo->quote($val);
                        }, $row);
                        $backup .= "INSERT INTO `$table` ($columnList) VALUES (" . implode(', ', $values) . ");\n";
                    }
                    $backup .= "\n";
                }
                
                $tablesDone++;
            }
            
            $backup .= "SET FOREIGN_KEY_CHECKS=1;\n";
            
            file_put_contents($backupFile, $backup);
            $fileSize = filesize($backupFile);
            
            // Store backup path in session
            $_SESSION['backups'][$type] = $backupFile;
            
            jsonResponse([
                'success' => true,
                'file' => basename($backupFile),
                'size' => $fileSize,
                'tables' => $totalTables
            ]);
        } catch (Exception $e) {
            jsonError('Backup failed: ' . $e->getMessage());
        }
        break;

    case 'analyze':
        // Analyze database differences
        $source = getConnection('source');
        $target = getConnection('target');
        
        if (!$source || !$target) {
            jsonError('Connections not found');
        }
        
        $sourcePdo = createPDO($source);
        $targetPdo = createPDO($target);
        
        if (!$sourcePdo || !$targetPdo) {
            jsonError('Database connection failed');
        }
        
        try {
            $result = [
                'source' => analyzeDatabase($sourcePdo, $source['database']),
                'target' => analyzeDatabase($targetPdo, $target['database']),
                'differences' => []
            ];
            
            // Compare tables
            $allTables = array_unique(array_merge(
                array_keys($result['source']['tables']),
                array_keys($result['target']['tables'])
            ));
            sort($allTables);
            
            foreach ($allTables as $table) {
                $inSource = isset($result['source']['tables'][$table]);
                $inTarget = isset($result['target']['tables'][$table]);
                
                $diff = [
                    'table' => $table,
                    'status' => 'ok',
                    'issues' => []
                ];
                
                if (!$inSource) {
                    $diff['status'] = 'missing_source';
                } elseif (!$inTarget) {
                    $diff['status'] = 'missing_target';
                } else {
                    // Compare columns
                    $sourceTable = $result['source']['tables'][$table];
                    $targetTable = $result['target']['tables'][$table];
                    
                    $allColumns = array_unique(array_merge(
                        array_keys($sourceTable['columns']),
                        array_keys($targetTable['columns'])
                    ));
                    
                    foreach ($allColumns as $col) {
                        $inSourceCol = isset($sourceTable['columns'][$col]);
                        $inTargetCol = isset($targetTable['columns'][$col]);
                        
                            if (!$inSourceCol) {
                                $diff['issues'][] = [
                                    'type' => 'missing_column_source',
                                    'column' => $col,
                                    'target_def' => $targetTable['columns'][$col]
                                ];
                            } elseif (!$inTargetCol) {
                                $diff['issues'][] = [
                                    'type' => 'missing_column_target',
                                    'column' => $col,
                                    'source_def' => $sourceTable['columns'][$col]
                                ];
                        } else {
                            // Compare column definitions
                            $sourceCol = $sourceTable['columns'][$col];
                            $targetCol = $targetTable['columns'][$col];
                            
                            $sourceType = normalizeColumnType($sourceCol['type']);
                            $targetType = normalizeColumnType($targetCol['type']);
                            
                            if ($sourceType !== $targetType) {
                                $diff['issues'][] = [
                                    'type' => 'type_mismatch',
                                    'column' => $col,
                                    'source_type' => $sourceCol['type'],
                                    'target_type' => $targetCol['type']
                                ];
                            }
                            
                            if ($sourceCol['nullable'] !== $targetCol['nullable']) {
                                $diff['issues'][] = [
                                    'type' => 'nullable_mismatch',
                                    'column' => $col,
                                    'source' => $sourceCol['nullable'],
                                    'target' => $targetCol['nullable']
                                ];
                            }
                            
                            $sourceDefault = normalizeDefaultValue($sourceCol['default']);
                            $targetDefault = normalizeDefaultValue($targetCol['default']);
                            
                            if ($sourceDefault !== $targetDefault) {
                                $diff['issues'][] = [
                                    'type' => 'default_mismatch',
                                    'column' => $col,
                                    'source' => $sourceCol['default'],
                                    'target' => $targetCol['default']
                                ];
                            }
                        }
                    }
                    
                    // Compare indexes
                    $allIndexes = array_unique(array_merge(
                        array_keys($sourceTable['indexes']),
                        array_keys($targetTable['indexes'])
                    ));
                    
                    foreach ($allIndexes as $idx) {
                        $inSourceIdx = isset($sourceTable['indexes'][$idx]);
                        $inTargetIdx = isset($targetTable['indexes'][$idx]);
                        
                        if (!$inSourceIdx) {
                            $diff['issues'][] = [
                                'type' => 'missing_index_source',
                                'index' => $idx,
                                'target_def' => $targetTable['indexes'][$idx]
                            ];
                        } elseif (!$inTargetIdx) {
                            $diff['issues'][] = [
                                'type' => 'missing_index_target',
                                'index' => $idx,
                                'source_def' => $sourceTable['indexes'][$idx]
                            ];
                        } else {
                            $sourceIdx = $sourceTable['indexes'][$idx];
                            $targetIdx = $targetTable['indexes'][$idx];
                            
                            $sourceIdxNorm = normalizeIndexDef($sourceIdx);
                            $targetIdxNorm = normalizeIndexDef($targetIdx);
                            
                            if ($sourceIdxNorm != $targetIdxNorm) {
                                $diff['issues'][] = [
                                    'type' => 'index_mismatch',
                                    'index' => $idx,
                                    'source' => $sourceIdx,
                                    'target' => $targetIdx
                                ];
                            }
                        }
                    }
                    
                    if (!empty($diff['issues'])) {
                        $diff['status'] = 'warning';
                    }
                }
                
                $result['differences'][$table] = $diff;
            }
            
            jsonResponse(['success' => true, 'data' => $result]);
        } catch (Exception $e) {
            jsonError('Analysis failed: ' . $e->getMessage());
        }
        break;

    case 'generate_sql':
        // Generate SQL for a specific change
        $change = $input['change'] ?? [];
        if (empty($change)) {
            jsonError('Change data required');
        }
        
        $source = getConnection('source');
        $target = getConnection('target');
        
        if (!$source || !$target) {
            jsonError('Connections not found');
        }
        
        $sourcePdo = createPDO($source);
        $targetPdo = createPDO($target);
        
        try {
            $sql = generateMigrationSQL($change, $sourcePdo, $targetPdo);
            jsonResponse(['success' => true, 'sql' => $sql]);
        } catch (Exception $e) {
            jsonError('SQL generation failed: ' . $e->getMessage());
        }
        break;

    case 'execute':
        // Execute SQL changes
        $targetDb = $input['target_db'] ?? '';
        $sql = $input['sql'] ?? '';
        
        if (empty($sql)) {
            jsonResponse(['success' => true, 'message' => 'No changes']);
        }
        
        $config = getConnection($targetDb);
        if (!$config) {
            jsonError('Connection not found');
        }
        
        $pdo = createPDO($config);
        if (!$pdo) {
            jsonError('Database connection failed');
        }
        
        try {
            // First take a new backup
            $backupDir = sys_get_temp_dir() . '/db_migrator_backups';
            $timestamp = date('Y-m-d_H-i-s');
            $backupFile = "$backupDir/{$targetDb}_{$config['database']}_pre_execute_{$timestamp}.sql";
            
            // Get all tables for backup
            $tables = $pdo->query("SHOW TABLES")->fetchAll(PDO::FETCH_COLUMN);
            $backup = "-- Pre-execution Backup: {$config['database']}\n";
            $backup .= "-- Generated: " . date('Y-m-d H:i:s') . "\n\n";
            $backup .= "SET FOREIGN_KEY_CHECKS=0;\n\n";
            
            foreach ($tables as $table) {
                $stmt = $pdo->query("SHOW CREATE TABLE `$table`");
                $row = $stmt->fetch();
                $backup .= "DROP TABLE IF EXISTS `$table`;\n";
                $backup .= $row['Create Table'] . ";\n\n";
                
                $rows = $pdo->query("SELECT * FROM `$table`")->fetchAll();
                if (!empty($rows)) {
                    $columns = array_keys($rows[0]);
                    $columnList = '`' . implode('`, `', $columns) . '`';
                    
                    foreach ($rows as $row) {
                        $values = array_map(function($val) use ($pdo) {
                            if ($val === null) return 'NULL';
                            return $pdo->quote($val);
                        }, $row);
                        $backup .= "INSERT INTO `$table` ($columnList) VALUES (" . implode(', ', $values) . ");\n";
                    }
                    $backup .= "\n";
                }
            }
            
            $backup .= "SET FOREIGN_KEY_CHECKS=1;\n";
            file_put_contents($backupFile, $backup);
            
            // Execute SQL statements
            $pdo->beginTransaction();
            
            // Split SQL by semicolons but be careful with triggers etc
            $statements = array_filter(array_map('trim', explode(';', $sql)));
            
            foreach ($statements as $stmt) {
                if (!empty($stmt)) {
                    $pdo->exec($stmt);
                }
            }
            
            if ($pdo->inTransaction()) {
                $pdo->commit();
            }
            
            jsonResponse([
                'success' => true,
                'message' => 'Changes applied successfully',
                'backup' => basename($backupFile)
            ]);
        } catch (Exception $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            jsonError('Execution failed: ' . $e->getMessage());
        }
        break;

    case 'restore':
        // Restore from backup
        $type = $input['type'] ?? '';
        if (!in_array($type, ['source', 'target'])) {
            jsonError('Invalid restore type');
        }
        
        if (empty($_SESSION['backups'][$type])) {
            jsonError('Backup file not found');
        }
        
        $backupFile = $_SESSION['backups'][$type];
        if (!file_exists($backupFile)) {
            jsonError('Backup file does not exist');
        }
        
        $config = getConnection($type);
        if (!$config) {
            jsonError('Connection not found');
        }
        
        $pdo = createPDO($config);
        if (!$pdo) {
            jsonError('Database connection failed');
        }
        
        try {
            $sql = file_get_contents($backupFile);
            $pdo->exec($sql);
            
            jsonResponse([
                'success' => true,
                'message' => ucfirst($type) . ' database backup restored'
            ]);
        } catch (Exception $e) {
            jsonError('Restore failed: ' . $e->getMessage());
        }
        break;

    case 'disconnect':
        // Clear session data
        unset($_SESSION['connections']);
        unset($_SESSION['backups']);
        jsonResponse(['success' => true]);
        break;

    default:
        jsonError('Invalid action', 400);
}

// Helper function to analyze database structure
function analyzeDatabase($pdo, $dbName) {
    $result = [
        'database' => $dbName,
        'tables' => []
    ];
    
    $tables = $pdo->query("SHOW TABLES")->fetchAll(PDO::FETCH_COLUMN);
    
    foreach ($tables as $table) {
        $tableInfo = [
            'name' => $table,
            'columns' => [],
            'indexes' => [],
            'row_count' => 0
        ];
        
        // Get row count
        $count = $pdo->query("SELECT COUNT(*) FROM `$table`")->fetchColumn();
        $tableInfo['row_count'] = (int)$count;
        
        // Get columns
        $columns = $pdo->query("SHOW FULL COLUMNS FROM `$table`")->fetchAll();
        $position = 0;
        foreach ($columns as $col) {
            $position++;
            $tableInfo['columns'][$col['Field']] = [
                'name' => $col['Field'],
                'type' => $col['Type'],
                'nullable' => $col['Null'] === 'YES',
                'default' => $col['Default'],
                'extra' => $col['Extra'],
                'key' => $col['Key'],
                'collation' => $col['Collation'],
                'position' => $position
            ];
        }
        
        // Get indexes
        $indexes = $pdo->query("SHOW INDEX FROM `$table`")->fetchAll();
        $indexGroups = [];
        foreach ($indexes as $idx) {
            $name = $idx['Key_name'];
            if (!isset($indexGroups[$name])) {
                $indexGroups[$name] = [
                    'name' => $name,
                    'unique' => !$idx['Non_unique'],
                    'columns' => []
                ];
            }
            $indexGroups[$name]['columns'][$idx['Seq_in_index']] = $idx['Column_name'];
        }
        
        foreach ($indexGroups as $name => $idx) {
            ksort($idx['columns']);
            $tableInfo['indexes'][$name] = [
                'name' => $name,
                'unique' => $idx['unique'],
                'columns' => array_values($idx['columns'])
            ];
        }
        
        $result['tables'][$table] = $tableInfo;
    }
    
    return $result;
}

// Helper function to generate migration SQL
function generateMigrationSQL($change, $sourcePdo, $targetPdo) {
    $sql = [];
    $direction = $change['direction'] ?? 'to_target';
    $table = $change['table'] ?? '';
    $changeType = $change['type'] ?? '';
    
    switch ($changeType) {
        case 'create_table':
            $fromPdo = $direction === 'to_target' ? $sourcePdo : $targetPdo;
            $stmt = $fromPdo->query("SHOW CREATE TABLE `$table`");
            $row = $stmt->fetch();
            $sql[] = $row['Create Table'];
            break;
            
        case 'drop_table':
            $sql[] = "DROP TABLE IF EXISTS `$table`";
            break;
            
        case 'add_column':
            $column = $change['column'] ?? '';
            $definition = $change['definition'] ?? [];
            $colDef = buildColumnDefinition($definition);
            
            // Find position
            $fromPdo = $direction === 'to_target' ? $sourcePdo : $targetPdo;
            $columns = $fromPdo->query("SHOW COLUMNS FROM `$table`")->fetchAll(PDO::FETCH_COLUMN);
            $pos = array_search($column, $columns);
            
            $positionClause = '';
            if ($pos === 0) {
                $positionClause = ' FIRST';
            } elseif ($pos > 0) {
                $positionClause = " AFTER `{$columns[$pos-1]}`";
            }
            
            $sql[] = "ALTER TABLE `$table` ADD COLUMN `$column` $colDef$positionClause";
            break;
            
        case 'drop_column':
            $column = $change['column'] ?? '';
            $sql[] = "ALTER TABLE `$table` DROP COLUMN `$column`";
            break;
            
        case 'modify_column':
            $column = $change['column'] ?? '';
            $definition = $change['definition'] ?? [];
            $colDef = buildColumnDefinition($definition);
            $sql[] = "ALTER TABLE `$table` MODIFY COLUMN `$column` $colDef";
            break;
            
        case 'add_index':
            $index = $change['index'] ?? [];
            $indexName = $index['name'] ?? '';
            $columns = $index['columns'] ?? [];
            $unique = $index['unique'] ?? false;
            
            $colList = '`' . implode('`, `', $columns) . '`';
            $uniqueStr = $unique ? 'UNIQUE ' : '';
            
            if ($indexName === 'PRIMARY') {
                $sql[] = "ALTER TABLE `$table` ADD PRIMARY KEY ($colList)";
            } else {
                $sql[] = "ALTER TABLE `$table` ADD {$uniqueStr}INDEX `$indexName` ($colList)";
            }
            break;
            
        case 'drop_index':
            $indexName = $change['index_name'] ?? '';
            if ($indexName === 'PRIMARY') {
                $sql[] = "ALTER TABLE `$table` DROP PRIMARY KEY";
            } else {
                $sql[] = "ALTER TABLE `$table` DROP INDEX `$indexName`";
            }
            break;
    }
    
    return implode(";\n", $sql);
}

function buildColumnDefinition($def) {
    $parts = [$def['type']];
    
    if (!$def['nullable']) {
        $parts[] = 'NOT NULL';
    } else {
        $parts[] = 'NULL';
    }
    
    if ($def['default'] !== null) {
        if (strtoupper($def['default']) === 'CURRENT_TIMESTAMP' || 
            strtoupper($def['default']) === 'NULL') {
            $parts[] = "DEFAULT {$def['default']}";
        } else {
            $parts[] = "DEFAULT '{$def['default']}'";
        }
    }
    
    if (!empty($def['extra'])) {
        $parts[] = $def['extra'];
    }
    
    return implode(' ', $parts);
}
