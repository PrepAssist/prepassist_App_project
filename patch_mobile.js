const fs = require('fs');

function patchMobileFile(path) {
    if (!fs.existsSync(path)) return;
    let content = fs.readFileSync(path, 'utf8');

    if (!content.includes('simulatedProgress')) {
        content = content.replace(
            'const [loading, setLoading] = useState(false);',
            'const [loading, setLoading] = useState(false);\n  const [simulatedProgress, setSimulatedProgress] = useState(0);'
        );
        
        // In handleEvaluate / handleUpload, set interval
        content = content.replace(
            'setLoading(true);',
            'setLoading(true);\n    setSimulatedProgress(0);\n    const progressInterval = setInterval(() => {\n      setSimulatedProgress(prev => {\n        const remaining = 95 - prev;\n        return prev + remaining * 0.1;\n      });\n    }, 500);\n    // @ts-ignore\n    global.progressInterval = progressInterval;'
        );
        
        // On success / error catch block
        content = content.replace(
            /setLoading\(false\);/g,
            'clearInterval(global.progressInterval);\n      setSimulatedProgress(100);\n      setTimeout(() => setLoading(false), 500);'
        );
        
        // Add progress bar UI
        const uiOld = '<ActivityIndicator size="large" color="#F97316" style={styles.loader} />';
        const uiNew = `<View style={{ width: '100%', height: 12, backgroundColor: 'rgba(249, 115, 22, 0.2)', borderRadius: 6, overflow: 'hidden', marginVertical: 10 }}>
                         <View style={{ height: '100%', backgroundColor: '#F97316', width: \`\${Math.max(5, simulatedProgress)}%\` }} />
                       </View>
                       <Text style={{ color: '#F97316', fontWeight: 'bold', marginBottom: 10 }}>{Math.round(simulatedProgress)}%</Text>`;
        
        if (content.includes(uiOld)) {
            content = content.replace(uiOld, uiNew);
        } else {
            // Find another ActivityIndicator
            content = content.replace(
                /<ActivityIndicator[^>]+>/,
                uiNew
            );
        }
        
        fs.writeFileSync(path, content, 'utf8');
        console.log("Patched " + path);
    } else {
        console.log("Already patched " + path);
    }
}

patchMobileFile('/Users/praneeth/Desktop/prepassist/Mobile_App/artifacts/mobile/app/evaluate-mains.tsx');
patchMobileFile('/Users/praneeth/Desktop/prepassist/Mobile_App/artifacts/mobile/app/xray.tsx');
