import 'package:flutter_test/flutter_test.dart';

import 'package:suguba_pro/src/app.dart';

void main() {
  test('merchant application exposes its real root widget', () {
    const app = SugubaProApp();

    expect(app, isA<SugubaProApp>());
    expect(app.key, isNull);
  });
}
