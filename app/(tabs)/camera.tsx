import { StubScreen } from '@/components/StubScreen';
import { useStrings } from '@/i18n';

export default function CameraScreen() {
  const s = useStrings();
  return <StubScreen icon="camera" title={s.stub.cameraTitle} body={s.stub.cameraBody} badge={s.stub.comingSoon} />;
}
