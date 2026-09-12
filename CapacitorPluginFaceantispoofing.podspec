require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

Pod::Spec.new do |s|
  s.name = 'CapacitorPluginFaceantispoofing'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.homepage = package['repository']['url']
  s.author = package['author']
  s.source = { :git => package['repository']['url'], :tag => s.version.to_s }
  s.source_files = 'ios/Sources/**/*.{swift,h,m,c,cc,mm,cpp}'
  # Tools.filePathForResourceName searches this bundle as well as the
  # framework and main bundles, so either packaging route resolves the models.
  s.resource_bundles = {'CapacitorPluginFaceantispoofing' => ['ios/Sources/**/*.tflite']}
  s.ios.deployment_target = '15.0'
  s.dependency 'Capacitor'
  s.dependency 'TensorFlowLiteSwift', '~> 2.17.0'
  s.dependency 'TensorFlowLiteC', '~> 2.17.0'
  s.swift_version = '5.1'
end
