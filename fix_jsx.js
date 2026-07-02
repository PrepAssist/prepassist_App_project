const fs = require('fs');

function fixFile(path) {
    if (!fs.existsSync(path)) return;
    let content = fs.readFileSync(path, 'utf8');
    
    // Remove the bad </Text></>
    content = content.replace(/<\/Text><\/>/g, '</Text>');
    
    // Remove the bad <><View style=...
    content = content.replace(/<><View style={{ width: '100%', height: 12, backgroundColor: 'rgba\(249, 115, 22, 0.2\)', borderRadius: 6, overflow: 'hidden', marginVertical: 10 }}>/g, 
        '<View style={{ width: \'100%\', height: 12, backgroundColor: \'rgba(249, 115, 22, 0.2)\', borderRadius: 6, overflow: \'hidden\', marginVertical: 10 }}>'
    );
    
    // Now precisely wrap the progress bar
    const progressBlock = `<View style={{ width: '100%', height: 12, backgroundColor: 'rgba(249, 115, 22, 0.2)', borderRadius: 6, overflow: 'hidden', marginVertical: 10 }}>
                         <View style={{ height: '100%', backgroundColor: '#F97316', width: \`\${Math.max(5, simulatedProgress)}%\` }} />
                       </View>
                       <Text style={{ color: '#F97316', fontWeight: 'bold', marginBottom: 10 }}>{Math.round(simulatedProgress)}%</Text>`;
                       
    const wrappedProgressBlock = `<>
                       <View style={{ width: '100%', height: 12, backgroundColor: 'rgba(249, 115, 22, 0.2)', borderRadius: 6, overflow: 'hidden', marginVertical: 10 }}>
                         <View style={{ height: '100%', backgroundColor: '#F97316', width: \`\${Math.max(5, simulatedProgress)}%\` }} />
                       </View>
                       <Text style={{ color: '#F97316', fontWeight: 'bold', marginBottom: 10 }}>{Math.round(simulatedProgress)}%</Text>
                       </>`;
                       
    // Note: there might be exact whitespace differences, so let's use a regex
    content = content.replace(
        /<View style={{ width: '100%', height: 12, backgroundColor: 'rgba\(249, 115, 22, 0.2\)', borderRadius: 6, overflow: 'hidden', marginVertical: 10 }}>\s*<View style={{ height: '100%', backgroundColor: '#F97316', width: `\${Math\.max\(5, simulatedProgress\)}%` }} \/>\s*<\/View>\s*<Text style={{ color: '#F97316', fontWeight: 'bold', marginBottom: 10 }}>{Math\.round\(simulatedProgress\)}%<\/Text>/g,
        wrappedProgressBlock
    );
    
    fs.writeFileSync(path, content, 'utf8');
}

fixFile('/Users/praneeth/Desktop/prepassist/Mobile_App/artifacts/mobile/app/xray.tsx');
fixFile('/Users/praneeth/Desktop/prepassist/Mobile_App/artifacts/mobile/app/evaluate-mains.tsx');
console.log("Fixed files");
