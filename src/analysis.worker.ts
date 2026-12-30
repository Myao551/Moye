import { analyze } from './analysis'

self.onmessage = ({ data }: MessageEvent<{ id: number, text: string }>) => {
  self.postMessage({ id: data.id, ...analyze(data.text) })
}
