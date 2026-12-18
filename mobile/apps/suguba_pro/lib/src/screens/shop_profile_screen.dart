import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:suguba_shared/suguba_shared.dart';

import '../providers.dart';

class ShopProfileScreen extends ConsumerStatefulWidget {
  const ShopProfileScreen({required this.shopId, super.key});
  final String shopId;
  @override
  ConsumerState<ShopProfileScreen> createState() => _ShopProfileScreenState();
}

class _ShopProfileScreenState extends ConsumerState<ShopProfileScreen> {
  final _form = GlobalKey<FormState>();
  final _fields = <String, TextEditingController>{
    for (final name in [
      'name',
      'description',
      'region',
      'neighborhood',
      'shopPhone',
      'whatsappPhone',
      'openingHours',
      'returnPolicy',
      'lowStockThreshold',
    ])
      name: TextEditingController(),
  };
  bool _loading = true, _saving = false, _loaded = false;
  String? _error;
  final _imagePicker = ImagePicker();
  final List<String> _bannerUrls = [];
  final List<XFile> _selectedBanners = [];
  final Map<String, Map<String, dynamic>> _weeklyHours = {
    'monday': {'closed': false, 'intervals': [{'open': '08:00', 'close': '18:00'}]},
    'tuesday': {'closed': false, 'intervals': [{'open': '08:00', 'close': '18:00'}]},
    'wednesday': {'closed': false, 'intervals': [{'open': '08:00', 'close': '18:00'}]},
    'thursday': {'closed': false, 'intervals': [{'open': '08:00', 'close': '18:00'}]},
    'friday': {'closed': false, 'intervals': [{'open': '08:00', 'close': '18:00'}]},
    'saturday': {'closed': false, 'intervals': [{'open': '08:00', 'close': '14:00'}]},
    'sunday': {'closed': true, 'intervals': []},
  };
  static const _dayLabels = {
    'monday': 'Lundi', 'tuesday': 'Mardi', 'wednesday': 'Mercredi',
    'thursday': 'Jeudi', 'friday': 'Vendredi', 'saturday': 'Samedi',
    'sunday': 'Dimanche',
  };

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  @override
  void dispose() {
    for (final field in _fields.values) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final data = await ref
          .read(apiClientProvider)
          .request<Map<String, dynamic>>(
            path: '/shops/${widget.shopId}/profile',
            parser: (data) => Map<String, dynamic>.from(data as Map),
          );
      if (!mounted) return;
      for (final field in _fields.entries) {
        field.value.text = '${data[field.key] ?? ''}';
      }
      _bannerUrls
        ..clear()
        ..addAll((data['bannerUrls'] as List? ?? const []).whereType<String>());
      if (_bannerUrls.isEmpty && data['bannerUrl'] is String && (data['bannerUrl'] as String).isNotEmpty) {
        _bannerUrls.add(data['bannerUrl'] as String);
      }
      if (data['weeklyHours'] is Map) {
        _weeklyHours
          ..clear()
          ..addEntries((data['weeklyHours'] as Map).entries.map((entry) =>
            MapEntry(entry.key.toString(), Map<String, dynamic>.from(entry.value as Map))));
      }
      setState(() => _loaded = true);
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickBanners() async {
    final remaining = 10 - _bannerUrls.length - _selectedBanners.length;
    if (remaining <= 0) return;
    final images = await _imagePicker.pickMultiImage(imageQuality: 85);
    if (!mounted || images.isEmpty) return;
    setState(() => _selectedBanners.addAll(images.take(remaining)));
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final client = ref.read(apiClientProvider);
      if (_selectedBanners.isNotEmpty) {
        final formData = FormData();
        for (final image in _selectedBanners) {
          formData.files.add(MapEntry('files', await MultipartFile.fromFile(image.path, filename: image.name)));
        }
        final response = await client.dio.post<List<dynamic>>('/uploads/images', data: formData);
        final uploaded = (response.data ?? const []).map((item) => Map<String, dynamic>.from(item as Map)['url'] as String).toList();
        _bannerUrls.addAll(uploaded);
        _selectedBanners.clear();
      }
      await client.request<void>(
            method: 'PATCH',
            path: '/shops/${widget.shopId}',
            data: {
              for (final entry in _fields.entries)
                entry.key: entry.key == 'lowStockThreshold'
                    ? int.parse(entry.value.text)
                    : entry.value.text.trim(),
              'bannerUrls': _bannerUrls,
              'bannerUrl': _bannerUrls.isEmpty ? '' : _bannerUrls.first,
              'weeklyHours': _weeklyHours,
            },
            parser: (_) {},
          );
      if (!mounted) return;
      try {
        await ref.read(authControllerProvider.notifier).refreshProfile();
      } on ApiException catch (error) {
        if (mounted) {
          setState(
            () => _error =
                'Profil enregistré, mais actualisation impossible : ${error.message}',
          );
        }
        return;
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Profil de boutique enregistré.')),
        );
      }
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _field(
    String key,
    String label, {
    bool required = false,
    int? maxLength,
    bool numeric = false,
  }) => TextFormField(
    controller: _fields[key],
    maxLength: maxLength,
    keyboardType: numeric ? TextInputType.number : TextInputType.text,
    inputFormatters: numeric ? [FilteringTextInputFormatter.digitsOnly] : null,
    decoration: InputDecoration(labelText: label),
    validator: (value) {
      final text = value?.trim() ?? '';
      if (required && text.isEmpty) return 'Ce champ est requis.';
      if (numeric &&
          (int.tryParse(text) == null || int.parse(text) > 1000000)) {
        return 'Saisissez un nombre entre 0 et 1 000 000.';
      }
      return null;
    },
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Profil de boutique')),
    body: _loading
        ? const Center(child: CircularProgressIndicator())
        : ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (_error != null) ...[
                Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
                TextButton(
                  onPressed: _loading ? null : _load,
                  child: const Text('Recharger'),
                ),
              ],
              if (_loaded)
                Form(
                  key: _form,
                  child: Column(
                    children: [
                      _field('name', 'Nom', required: true, maxLength: 100),
                      _field('description', 'Description', maxLength: 500),
                      _field(
                        'region',
                        'Région',
                        required: true,
                        maxLength: 100,
                      ),
                      _field(
                        'neighborhood',
                        'Quartier',
                        required: true,
                        maxLength: 100,
                      ),
                      _field(
                        'shopPhone',
                        'Téléphone',
                        required: true,
                        maxLength: 30,
                      ),
                      _field('whatsappPhone', 'WhatsApp', maxLength: 30),
                      _field('openingHours', 'Horaires', maxLength: 200),
                      _field(
                        'returnPolicy',
                        'Politique de retour',
                        maxLength: 500,
                      ),
                      _field(
                        'lowStockThreshold',
                        'Seuil de stock faible par variante',
                        required: true,
                        numeric: true,
                      ),
                      const Text(
                        'Les ruptures sont distinctes du stock faible.',
                      ),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _saving ? null : _save,
                        child: Text(
                          _saving ? 'Enregistrement…' : 'Enregistrer',
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
  );
}
