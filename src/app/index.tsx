import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { SplatViewer } from '@/components/SplatViewer';
import { localUriForModule } from '@/render/loadSplat';

const DEV_SPLAT = require('../../assets/splats/vintage-cash-register.spz');

export default function Index() {
  const [uri, setUri] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    localUriForModule(DEV_SPLAT).then(setUri, (e: Error) => setError(e.message));
  }, []);
  return (
    <View style={{ flex: 1, paddingTop: 60 }}>
      {uri ? <SplatViewer uri={uri} onError={(e) => setError(e.message)} /> : null}
      {error ? <Text style={{ color: 'white' }}>{error}</Text> : null}
    </View>
  );
}
