import os

files_to_fix = [
    'screens/rag-notes.tsx',
    'screens/raw-notes.tsx',
    'screens/upgrade.tsx',
    'screens/verify-email.tsx',
    'screens/weak-areas.tsx',
    'screens/xray.tsx'
]

for filepath in files_to_fix:
    if os.path.exists(filepath):
        with open(filepath, 'r') as f:
            content = f.read()
            
        content = content.replace("import { Alert,  useNavigation } from '@react-navigation/native';", "import { useNavigation } from '@react-navigation/native';")
        content = content.replace("import { Alert,  Stack }", "import { Stack }")
        content = content.replace("import { Alert, ", "import { ")
        
        # Also fix the weird React import in rag-notes
        if 'rag-notes.tsx' in filepath:
            content = content.replace("import React from 'react';\nimport { useNavigation } from '@react-navigation/native';\n// , { useState, useRef } from \"react\";", "import React, { useState, useRef } from 'react';\nimport { useNavigation } from '@react-navigation/native';")
            
        with open(filepath, 'w') as f:
            f.write(content)
