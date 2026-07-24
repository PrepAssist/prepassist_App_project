import os
import re

def migrate_file(filepath):
    with open(filepath, 'r') as f:
        content = f.read()
        
    original = content

    # Remove expo-router completely
    content = re.sub(r'import\s+\{.*\}\s+from\s+[\'"]expo-router[\'"];\n?', '', content)

    # Inject useNavigation if missing and navigation is used
    if 'navigation.navigate(' in content or 'navigation.goBack(' in content or 'navigation.replace(' in content:
        if 'useNavigation' not in content:
            # find first import and inject it
            content = content.replace("import React", "import React from 'react';\nimport { useNavigation } from '@react-navigation/native';\n// ")
            if "const navigation = useNavigation<any>();" not in content:
                # Add it after first component declaration roughly
                content = re.sub(r'export default function (\w+)\([^)]*\)\s*\{', r'export default function \1() {\n  const navigation = useNavigation<any>();', content)

    # Clean up Haptics
    content = re.sub(r'Haptics\.notificationAsync\([^)]+\);', 'Haptics.notificationAsync();', content)
    content = re.sub(r'Haptics\.impactAsync\([^)]+\);', 'Haptics.impactAsync();', content)

    # Clean up alert missing
    if 'Alert.alert' not in content and 'alert(' in content:
        content = content.replace('alert(', 'Alert.alert(')
        if 'import { Alert' not in content:
            content = content.replace("import {", "import { Alert,")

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
                    migrate_file(filepath)
    print("Migration phase 3 script completed.")

if __name__ == '__main__':
    main()
