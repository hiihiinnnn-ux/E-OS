# EL-OS

نظام تشغيل مفتوح المصدر مبني على Debian 13 ونواة Linux لأجهزة x86-64، بسطح مكتب EL-I وتطبيقات مطوّرة باستخدام C وTypeScript.

[تنزيل Genesis 0.0.4](https://e-os.space/#download) · [دليل التثبيت](distribution/INSTALLATION.md)

## تقدّم نواة EL Kernel المستقلة

تقلع النواة المستقلة المكتوبة بلُغتي C والتجميع داخل QEMU وتفتح [واجهة أوامر نصية](research/el-kernel/README.md#try-the-interactive-kernel). يمكن عرض أجهزة PCI على الناقل الأول، وفحص الذاكرة ووقت التشغيل، وحفظ الملفات النصية في قرص افتراضي مخصّص عند استخدام حزمة التشغيل المباشر. تبقى جلسات GRUB مؤقتة. ما زال إصدار Genesis يستخدم نواة Linux.

نجحت ثمانية اختبارات للإقلاع وثلاث جلسات تفاعلية مع كلّ من GCC وClang. شملت الجلسات الإقلاع المباشر وBIOS وUEFI. تعمل النواة على معالج افتراضي واحد، ولم تُختبر على عتاد فعلي. لا تدعم تشغيل تطبيقات Linux.

[سجلّات الاختبار](https://github.com/hiihiinnnn-ux/E-OS/actions/runs/53175512163) · [طلب المراجعة رقم ٥٠](https://github.com/hiihiinnnn-ux/E-OS/pull/50)

[English](README.md) · [Architecture](docs/architecture/overview.md) · [Design](docs/design/el-i.md) · [Roadmap](ROADMAP.md)
