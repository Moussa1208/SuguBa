import 'package:flutter_test/flutter_test.dart';

import 'package:suguba_driver/src/app.dart';

void main() {
  test('driver application exposes its real root widget', () {
    const app = SugubaDriverApp();

    expect(app, isA<SugubaDriverApp>());
    expect(app.key, isNull);
  });
}
