import { Bloom, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'

export default function PostEffects() {
  return (
    <EffectComposer multisampling={0}>
      <Bloom intensity={0.14} luminanceThreshold={0.78} luminanceSmoothing={0.24} mipmapBlur />
      <Vignette offset={0.2} darkness={0.19} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  )
}
