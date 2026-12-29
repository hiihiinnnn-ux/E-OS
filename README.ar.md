# EL-OS

نظام تشغيل مفتوح المصدر مبني على Debian 13 ونواة Linux لأجهزة x86-64، بسطح مكتب EL-I وتطبيقات مطوّرة باستخدام C وTypeScript.

[تنزيل Genesis 0.0.4](https://e-os.space/#download) · [دليل التثبيت](distribution/INSTALLATION.md)

## تقدّم نواة EL Kernel المستقلة

أقلعت النواة التجريبية المكتوبة بلُغتَي C والتجميع عبر BIOS وUEFI داخل QEMU. خصّصت صفحتين منفصلتين من الذاكرة، حجم كلّ منهما ٤ كيلوبايت، وتحقّقت من أن الكتابة في إحداهما لا تغيّر محتوى الأخرى، ثم توقّفت. ما زال إصدار Genesis يستخدم نواة Linux.

**نجحت الاختبارات الـ١٤** على المراجعة [`732b8c3`](https://github.com/hiihiinnnn-ux/E-OS/tree/732b8c38bc3b3492f425e31202cf880c8e71d8a3/research/el-kernel). اختبرنا سبع حالات مع كلّ من المترجمين GCC وClang.

- تعرّفت النواة على مؤشر جداول ACPI القديم مع BIOS والحديث مع UEFI، وأقلعت أيضاً عند تعطيل ACPI.
- منع المعالج الكتابة فوق تعليمات النواة وتنفيذ البيانات كتعليمات. توقّفت النواة مبكراً عند غياب ميزة NX.
- اكتشفت ذاكرة تتجاوز حدّ ٤ غيغابايت واستبعدتها من التخصيص المبكر.

تعمل النواة التجريبية حالياً على معالج افتراضي واحد. لم نختبرها على عتاد فعلي بعد، ولا تشغّل تطبيقات Linux. تشمل الخطوات التالية المقاطعات والمؤقّتات وجدولة المهام.

[نتائج الإقلاع](https://e-os.space/#kernel) · [سجلّات الاختبار](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/52596465224) · [طلب المراجعة رقم ٤٧](https://github.com/hiihiinnnn-ux/E-OS/pull/47)

[English](README.md) · [Architecture](docs/architecture/overview.md) · [Design](docs/design/el-i.md) · [Roadmap](ROADMAP.md)
