import os
import re

def clean_duplicate_alerts(filepath):
    with open(filepath, 'r') as f:
        lines = f.readlines()
        
    original = "".join(lines)
    
    # We want to remove lines that say "import { Alert, " if they are duplicates or malformed.
    # Actually, a safer way is to just find the line we injected and delete it if there's already an Alert import.
    
    new_lines = []
    has_alert_import = False
    for line in lines:
        if 'import { Alert' in line and not line.startswith('//'):
            if has_alert_import:
                # This is a duplicate, skip it unless it imports something else too
                if line.strip() == 'import { Alert, ':
                    continue # Skip our bad injection
                elif line.strip() == 'import { Alert } from "react-native";':
                    continue
            else:
                has_alert_import = True
        new_lines.append(line)
        
    content = "".join(new_lines)
    
    # Fix the bad injection where we added 'import { Alert, ' instead of properly merging.
    content = content.replace("import { Alert, import {", "import { Alert, ")
    content = content.replace("import { Alert, \nimport {", "import { Alert, \n  ")
    
    # Let's just do a simpler regex: if "import { Alert," appears on a line by itself, remove it.
    content = re.sub(r'^import\s+\{\s*Alert,\s*$\n?', '', content, flags=re.MULTILINE)
    
    # Ensure there is exactly one React Native import that contains Alert if it's used.
    # Actually the compiler error was `Duplicate identifier 'Alert'`.
    # Let's just find and replace the exact bad injections from migrate_imports_4.py:
    # `content.replace("import {", "import { Alert, ")`
    
    if content != original:
        with open(filepath, 'w') as f:
            f.write(content)

def main():
    root_dirs = ['screens', 'components', 'lib', 'hooks', 'contexts']
    for root_dir in root_dirs:
        if not os.path.exists(root_dir):
            continue
        for dirpath, _, filenames in os.walk(root_dir):
            for filename in filenames:
                if filename.endswith('.tsx') or filename.endswith('.ts') or filename.endswith('.js'):
                    filepath = os.path.join(dirpath, filename)
                    clean_duplicate_alerts(filepath)

if __name__ == '__main__':
    main()
