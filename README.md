# Migreus - Database Migration Tool

A safe, user-friendly database schema migration tool. Compare local (development) and production databases, review differences, and synchronize safely.

## Features

- 🔐 **Secure Connections**: Encrypted credential storage, CSRF protection
- 💾 **Automatic Backups**: Creates backups before operations
- 🔍 **Detailed Comparison**: Table, column, type, and index comparison
- ↔️ **Two-Way Sync**: Source → Target or Target → Source
- 📝 **SQL Preview**: Review SQL before applying changes
- 🔄 **Rollback**: Restore quickly from backups
- 🎨 **Modern UI**: Polished UI with responsive layout

## Requirements

- PHP 7.4+
- MySQL / MariaDB
- PDO MySQL extension
- OpenSSL extension

## Installation

1. Upload the files to your web server:
   ```
   migreus/
   ├── index.php
   ├── api.php
   └── app.js
   ```

2. Ensure your web server can execute PHP files.

3. Open in your browser:
   ```
   http://localhost/migreus/
   ```

## Usage

### 1) Connection Screen
- Enter **Source** (development) database credentials on the left
- Enter **Target** (production) database credentials on the right
- Click **Connect and Continue**

### 2) Setup and Backup Screens
- The setup flow prepares both database connections for migration
- Backups are created automatically for both databases
- Track progress on screen
- Backups are stored in the system temp directory

### 3) Comparison Screen

#### Color Legend
- 🔴 **Red**: Missing table (exists on one side, not on the other)
- 🟡 **Yellow**: Differences (column/type/index mismatch)
- 🟢 **Green**: Full match

#### Actions
- Click a table to expand it (both sides expand together)
- Use the middle arrows to queue changes
- Use the bottom bar actions:
  - **Clear All**: Remove pending changes
  - **Re-backup**: Create new backups
  - **Restore Backups**: Restore from previous backups
  - **Proceed to SQL**: Go to SQL preview

### 4) SQL Preview Screen
- Review generated SQL statements
- Separate panels for Source and Target
- Use **Back** to return to comparison
- Use **Execute Changes** to apply

## Screens Overview

1) **Login / Connection Form**  
Enter Source and Target credentials side-by-side, test connectivity, then proceed.

2) **Setup & Backup**  
The tool validates connections, then creates fresh backups for both databases before any changes.

3) **Comparison**  
Tables, columns, and indexes are compared with visual diffs. Use the center actions to queue changes and review them before execution.

## Visuals

![Connection screen](https://www.orzed.com/pubimg/migreus1.png)
![Setup & backup screen](https://www.orzed.com/pubimg/migreus2.png)
![Comparison screen](https://www.orzed.com/pubimg/migreus3.png)
![Comparison screen](https://www.orzed.com/pubimg/migreus4.png)

## Security Notes

1. **CSRF Protection**: Unique token per session
2. **Encrypted Storage**: Credentials are encrypted with AES-256
3. **Session-scoped**: Data lives only within the session
4. **Automatic Backups**: Taken before operations
5. **Transactions**: SQL executed within a transaction

## Important Warnings

⚠️ **IMPORTANT**: This tool only applies **schema** changes (CREATE TABLE, ALTER TABLE, etc.). It does not migrate data.

Before running on production:
- Consider taking a manual backup
- Test in a staging environment
- Review the generated SQL carefully

## Supported Changes

- ✅ Create table
- ✅ Add column
- ✅ Modify column type
- ✅ Add index
- ✅ Nullable changes
- ✅ Default value changes

## Troubleshooting

### Connection Errors
- Check host, port, and credentials
- Ensure remote connections are allowed
- Check firewall settings

### Backup Errors
- Ensure PHP can write to the temp directory
- Check disk space

### SQL Execution Errors
- Check foreign key constraints
- Check for special characters in table names

## License

MIT License - Free to use.

## Contributing

Pull requests are welcome. For major changes, please open an issue first.

## Author & Links

- GitHub (project): https://github.com/ugurakcil/migreus
- GitHub (profile): https://github.com/ugurakcil
- Instagram: https://instagram.com/datasins
- LinkedIn: https://www.linkedin.com/in/ugurakcil/
- Website: https://ugurakcil.com
- Website: https://datasins.com
