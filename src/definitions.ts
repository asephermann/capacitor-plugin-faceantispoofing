export interface FaceAntiSpoofingPlugin {
  echo(options: { value: string }): Promise<{ value: string }>;
}
