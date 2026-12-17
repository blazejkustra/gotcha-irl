Pod::Spec.new do |s|
  s.name           = 'GotchaCapture'
  s.version        = '1.0.0'
  s.summary        = 'ARKit orbit capture and on-device object isolation for Gotcha IRL'
  s.license        = 'MIT'
  s.author         = 'Gotcha IRL'
  s.homepage       = 'https://github.com/blazejkustra/gotcha-irl'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/blazejkustra/gotcha-irl.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ARKit', 'AVFoundation', 'SceneKit', 'Vision', 'CoreImage', 'ImageIO'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
